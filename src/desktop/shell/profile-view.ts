import { mountPlatformAccount } from './platform-account-view.js';
import { pickProfileAvatar } from './profile-menu.js';
import { mountNeteaseAccount } from '../online/netease-account-view.js';
import {
  loadSourceOrder,
  moveSourceOrder,
  rankSources,
  saveSourceOrder,
  type SourceId,
  type SourceState,
} from '../online/source-routing.js';
import type { NeteaseTrack } from '../../shared/netease.js';
import type { PlatformPlaylist } from '../../shared/platform-accounts.js';

const NAMES: Record<SourceId, string> = {
  netease: '网易云音乐',
  qq: 'QQ 音乐',
  kugou: '酷狗音乐',
  ytmusic: 'YouTube Music',
};

/** 挂载「我的主页」：聚合多平台歌单、歌单曲目、按需账号管理以及可自定义顺序的音源优先级面板。 */
export function mountProfileView(
  host: HTMLElement,
  play: (platform: SourceId, tracks: NeteaseTrack[], index: number) => void
) {
  host.classList.add('profile-page');

  const hero = document.createElement('header');
  hero.className = 'profile-hero';
  const portraitBtn = document.createElement('button');
  portraitBtn.type = 'button';
  portraitBtn.className = 'profile-portrait-button';
  portraitBtn.title = '点击更换头像';
  portraitBtn.setAttribute('aria-label', '点击更换头像');
  const portrait = document.createElement('img');
  portrait.className = 'profile-portrait';
  portrait.src = localStorage.getItem('desktop-custom-avatar') || 'assets/avatar.jpg';
  portrait.alt = '';
  portraitBtn.append(portrait);
  portraitBtn.onclick = () => pickProfileAvatar();

  const identity = document.createElement('div');
  identity.className = 'profile-identity';
  const eyebrow = document.createElement('span');
  eyebrow.className = 'profile-eyebrow';
  eyebrow.textContent = 'YOUR LISTENING SPACE';
  const heading = document.createElement('h1');
  heading.textContent = '我的主页';
  const note = document.createElement('p');
  note.textContent = '收藏喜欢的声音，继续自己的故事。';
  identity.append(eyebrow, heading, note);
  hero.append(portraitBtn, identity);

  const lists = document.createElement('section');
  lists.className = 'profile-library';
  const title = document.createElement('h2');
  title.textContent = '我的歌单';
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.className = 'quiet';
  refresh.textContent = '刷新歌单';
  const sectionHead = document.createElement('div');
  sectionHead.className = 'profile-section-head';
  const titleWrap = document.createElement('div');
  const label = document.createElement('span');
  label.className = 'profile-eyebrow';
  label.textContent = 'YOUR COLLECTION';
  titleWrap.append(label, title);
  sectionHead.append(titleWrap, refresh);

  const tabs = document.createElement('div');
  tabs.className = 'profile-platform-tabs';
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', '歌单来源');
  const content = document.createElement('div');
  content.className = 'profile-playlists';
  lists.append(sectionHead, tabs, content);

  const accounts = document.createElement('aside');
  accounts.className = 'profile-accounts';
  const accountHeading = document.createElement('div');
  accountHeading.className = 'profile-section-head';
  const accountTitle = document.createElement('h2');
  accountTitle.textContent = '连接的账号';
  accountHeading.append(accountTitle);

  // 可由用户手动调整顺序的音源优先级面板
  const routingBox = document.createElement('section');
  routingBox.className = 'profile-routing';
  const routingHead = document.createElement('div');
  routingHead.className = 'profile-routing-head';
  const routingTitle = document.createElement('span');
  routingTitle.className = 'profile-routing-title';
  routingTitle.textContent = '音源优先级';
  const routingSummary = document.createElement('small');
  routingSummary.className = 'profile-routing-summary';
  routingSummary.textContent = '按需检查';
  routingHead.append(routingTitle, routingSummary);
  const routingList = document.createElement('div');
  routingList.className = 'profile-routing-list';
  routingBox.append(routingHead, routingList);

  const account = document.createElement('section');
  account.className = 'netease-account';
  accounts.append(accountHeading, routingBox, account);

  const layout = document.createElement('div');
  layout.className = 'profile-layout';
  layout.append(lists, accounts);
  host.append(hero, layout);

  let platform: SourceId = 'netease';
  let generation = 0;
  let routingGeneration = 0;
  let preferredOrder: SourceId[] = loadSourceOrder();
  let latestStates: Map<SourceId, SourceState> = new Map();

  /** 渲染可调优先级的平台顺位列表，确保平台名称不折行且即时持久化。 */
  const renderRouting = () => {
    const states: SourceState[] = preferredOrder.map(
      id => latestStates.get(id) ?? { id, connected: false, member: 'unknown', available: false }
    );
    const rankedPlayable = rankSources(states, preferredOrder, true);
    routingSummary.textContent = !latestStates.size
      ? '刷新时检查音源'
      : rankedPlayable.length
        ? `当前直连：${rankedPlayable.map(s => NAMES[s.id]).join(' → ')}`
        : '暂无可直连音源';

    routingList.replaceChildren();
    preferredOrder.forEach((id, index) => {
      const state = latestStates.get(id);
      const row = document.createElement('div');
      row.className = 'profile-routing-item';
      row.dataset.connected = String(Boolean(state?.connected));

      const rankNum = document.createElement('span');
      rankNum.className = 'profile-routing-rank';
      rankNum.textContent = String(index + 1);

      const info = document.createElement('div');
      info.className = 'profile-routing-info';
      const nameEl = document.createElement('strong');
      nameEl.textContent = NAMES[id];
      const badge = document.createElement('small');
      if (!state) {
        badge.textContent = '尚未检查';
      } else if (!state.connected) {
        badge.textContent = '未连接';
      } else if (state.available) {
        badge.textContent = state.member === 'yes' ? '可直连 · 会员' : '可直连';
      } else {
        badge.textContent = state.member === 'yes' ? '仅歌单 · 会员' : '仅歌单同步';
      }
      info.append(nameEl, badge);

      const controls = document.createElement('div');
      controls.className = 'profile-routing-controls';
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'quiet';
      up.textContent = '↑';
      up.title = `提高 ${NAMES[id]} 优先级`;
      up.setAttribute('aria-label', `提高 ${NAMES[id]} 优先级`);
      up.disabled = index === 0;
      up.onclick = () => {
        preferredOrder = saveSourceOrder(moveSourceOrder(preferredOrder, id, -1));
        renderRouting();
      };

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'quiet';
      down.textContent = '↓';
      down.title = `降低 ${NAMES[id]} 优先级`;
      down.setAttribute('aria-label', `降低 ${NAMES[id]} 优先级`);
      down.disabled = index === preferredOrder.length - 1;
      down.onclick = () => {
        preferredOrder = saveSourceOrder(moveSourceOrder(preferredOrder, id, 1));
        renderRouting();
      };

      controls.append(up, down);
      row.append(rankNum, info, controls);
      routingList.append(row);
    });
  };

  /** 读取三端真实登录与会员状态并刷新音源优先级列表。 */
  const refreshRouting = async () => {
    const ticket = ++routingGeneration;
    renderRouting();
    const settled = await Promise.allSettled([
      window.netease.status(),
      window.platformAccounts.status('qq'),
      window.platformAccounts.status('kugou'),
      window.platformAccounts.status('ytmusic'),
    ]);
    if (!host.isConnected || ticket !== routingGeneration) return;

    const toState = (
      id: SourceId,
      result: PromiseSettledResult<{ loggedIn: boolean; member?: 'yes' | 'no' | 'unknown' }>
    ): SourceState => {
      if (result.status !== 'fulfilled') return { id, connected: false, member: 'unknown', available: false };
      return {
        id,
        connected: result.value.loggedIn,
        member: result.value.loggedIn ? (result.value.member ?? 'unknown') : 'unknown',
        // 三平台均已接入合法直连流代理；每首歌曲仍由主进程逐次校验完整播放权限
        available: result.value.loggedIn,
      };
    };

    latestStates = new Map<SourceId, SourceState>([
      ['netease', toState('netease', settled[0])],
      ['qq', toState('qq', settled[1])],
      ['kugou', toState('kugou', settled[2])],
      ['ytmusic', toState('ytmusic', settled[3])],
    ]);
    renderRouting();
  };

  /** 打开某个歌单的曲目列表（共用 generation 防止切标签或连点时旧请求覆盖新画面）。 */
  const openPlaylist = async (active: SourceId, list: PlatformPlaylist) => {
    const request = ++generation;
    content.textContent = '正在读取歌曲…';
    try {
      const tracks =
        active === 'netease'
          ? await window.netease.tracks(list.id)
          : await window.platformAccounts.tracks(active, list.id);
      if (!host.isConnected || request !== generation) return;

      content.replaceChildren();
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'quiet';
      back.textContent = `← 返回${NAMES[active]}歌单`;
      back.onclick = () => void load();
      content.append(back);

      if (!tracks.length) {
        const empty = document.createElement('p');
        empty.textContent = '这个歌单里没有可显示的歌曲。';
        content.append(empty);
        return;
      }

      for (const [i, track] of tracks.entries()) {
        const row = document.createElement('div');
        row.className = 'source-row';
        const labelEl = document.createElement('span');
        const detail = [track.artist, track.album].filter(Boolean).join(' · ');
        labelEl.textContent = detail ? `${track.title} · ${detail}` : track.title;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quiet';
        // 三平台均已接入原生直连音频流：在 QQ/酷狗/网易云歌单中点播放直接按当前平台原曲 ID 播放，不再绕路重搜网易云
        button.textContent = '播放';
        button.onclick = () => play(active, tracks, i);
        row.append(labelEl, button);
        content.append(row);
      }
    } catch {
      if (host.isConnected && request === generation) {
        content.textContent = `读取${NAMES[active]}歌单歌曲失败，请稍后重试。`;
      }
    }
  };

  const load = async (force = false) => {
    const active = platform;
    const request = ++generation;
    for (const b of tabs.querySelectorAll<HTMLButtonElement>('button')) {
      b.setAttribute('aria-pressed', String(b.dataset.platform === active));
    }
    content.textContent = '正在读取歌单…';
    try {
      const playlists =
        active === 'netease'
          ? await window.netease.playlists(force)
          : await window.platformAccounts.playlists(active, force);
      if (!host.isConnected || request !== generation) return;
      content.replaceChildren();
      if (!playlists.length) {
        content.textContent = '没有可显示的歌单。';
        return;
      }
      for (const list of playlists) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'profile-playlist';
        const art = document.createElement('span');
        art.className = 'profile-playlist-art';
        art.textContent = '♫';
        const info = document.createElement('span');
        info.className = 'profile-playlist-info';
        const name = document.createElement('strong');
        name.textContent = list.name;
        const count = document.createElement('small');
        count.textContent = `${NAMES[active]} · ${list.count} 首`;
        info.append(name, count);
        const arrow = document.createElement('span');
        arrow.className = 'profile-playlist-arrow';
        arrow.textContent = '→';
        b.append(art, info, arrow);
        b.onclick = () => void openPlaylist(active, list);
        content.append(b);
      }
    } catch {
      if (host.isConnected && request === generation) {
        content.textContent = `读取${NAMES[active]}歌单失败，请检查登录状态或网络。`;
      }
    }
  };

  const onAccountChange = () => {
    void refreshRouting();
    void load(true);
  };

  // 默认按需检查账号状态，避免一进入主页就同时打三端网络造成卡顿
  mountNeteaseAccount(account, onAccountChange, true);

  for (const id of ['netease', 'qq', 'kugou'] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.platform = id;
    b.textContent = NAMES[id];
    b.onclick = () => {
      platform = id;
      void load();
    };
    tabs.append(b);
  }

  refresh.onclick = () => {
    void refreshRouting();
    void load(true);
  };

  const other = document.createElement('section');
  const otherTitle = document.createElement('h2');
  otherTitle.textContent = '其他账号';
  otherTitle.className = 'profile-other-title';
  other.append(otherTitle);
  for (const id of ['qq', 'kugou'] as const) {
    const panel = document.createElement('section');
    panel.className = 'netease-account';
    other.append(panel);
    mountPlatformAccount(panel, id, onAccountChange, true);
  }
  accounts.append(other);

  renderRouting();
  content.textContent = '选择歌单来源或点击刷新歌单，读取你的收藏。';
}
