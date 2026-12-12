import type { NeteaseTrack } from '../../shared/netease.js';
import { openNeteasePlayer, closeOnlinePlayer } from './online-player-dock.js';
import { formatText, localizedMarkup, t } from '../localization/i18n.js';
import type { CollectionApi } from '../../shared/collection.js';
import type { OnlineSourcesApi, OnlineSource } from '../../shared/online-sources.js';

const names = { netease: '网易云音乐', qq: 'QQ 音乐', bilibili: '哔哩哔哩' };

/** 在线链接页视图：统一管理网易云 / QQ 单曲与 B 站视频收藏，单曲行内直接支持套用歌词，避免重复表单与重复列表。 */
export class OnlineSourcesView {
  constructor(
    private api: OnlineSourcesApi,
    private notify: (text: string) => void,
    private pause: () => void,
    private current: () => string | undefined,
    private collection: CollectionApi,
    private playOnline: (tracks: NeteaseTrack[], index: number) => void,
    private openTopSearch?: (query?: string) => void,
    private openOfficialVideo?: (source:OnlineSource)=>void,
    private playPlatform?: (platform:'netease'|'qq',id:string,title:string)=>void
  ) {}

  searchFor(title: string, artist: string) {
    const q = [title, artist].filter(Boolean).join(' ');
    this.openTopSearch?.(q);
  }

  async mount(host: HTMLElement) {
    host.innerHTML = localizedMarkup`<h1>在线链接</h1><p>收藏 B 站视频链接，在播放页观看。</p><form class="source-form online-source-form"><label>歌曲或视频链接<input name="url" required maxlength="2048" placeholder="B 站链接或 BV 号"></label><label>收藏名称<input name="title" maxlength="200" placeholder="歌曲 / MV 名称（选填）"></label><button class="secondary">保存链接</button></form><p class="source-status" role="status"></p><div class="source-list"></div><div class="online-video"></div>`;

    const playNetease = (id: string, title: string) => {
      this.pause();
      openNeteasePlayer(id, title);
    };
    const status = host.querySelector<HTMLElement>('.source-status')!;
    const account=document.createElement('button');account.className='quiet';account.textContent='登录B站';
    account.onclick=()=>{account.disabled=true;void this.api.bilibiliLogin().then(s=>{account.textContent=s.loggedIn?'B站已登录 · 退出':'登录B站';if(s.loggedIn)account.onclick=()=>{void this.api.bilibiliLogout().then(()=>this.mount(host));};}).catch(()=>{status.textContent='B站登录未完成，请重试。';}).finally(()=>account.disabled=false);};
    host.querySelector('h1')!.after(account);
    void this.api.bilibiliStatus().then(s=>{if(s.loggedIn){account.textContent='B站已登录 · 退出';account.onclick=()=>{void this.api.bilibiliLogout().then(()=>this.mount(host));};}}).catch(()=>{});

    const list = host.querySelector<HTMLElement>('.source-list')!;
    const task = async (action: () => Promise<unknown>) => {
      try {
        await action();
      } catch (error) {
        if (host.isConnected) status.textContent = (error as Error).message;
      }
    };

    const render = (sources: OnlineSource[]) => {
      list.replaceChildren();
      if (!sources.length) {
        list.textContent = t('还没有保存链接。');
        return;
      }
      for (const source of sources) {
        const row = document.createElement('div');
        row.className = 'source-row';
        const label = document.createElement('span');
        label.textContent = `${source.title} · ${names[source.platform]}`;
        row.append(label);

        const button = (name: string, action: () => Promise<unknown>) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'quiet';
          b.textContent = t(name);
          b.onclick = () => {
            b.disabled = true;
            void task(action).finally(() => (b.disabled = false));
          };
          row.append(b);
          return b;
        };

        if (source.platform === 'bilibili') {
          button('在播放页观看',async()=>{this.pause();closeOnlinePlayer();this.openOfficialVideo?.(source);});
        } else {
          button('在播放页播放',async()=>{this.playPlatform?.(source.platform as 'netease'|'qq',source.remoteId,source.title);});
          // 直接在同一列表里为当前播放曲目套用该链接对应的平台歌词，消除页面上重复的“平台歌词”表单与列表
          const applyLyric = button('套用歌词', async () => {
            const id = this.current();
            if (!id) throw new Error('请先播放需要关联歌词的歌曲');
            status.textContent = t('正在获取歌词…');
            const result = await this.api.lyrics(source.key, id);
            window.dispatchEvent(new Event('lyrics-updated'));
            if (host.isConnected) {
              status.textContent = formatText('已保存原文 {1} 行；平台未提供的语言保留原有内容。', result.tracks.original.length);
            }
            this.notify('歌词已保存并立即生效');
          });
          applyLyric.disabled = !this.current();
          applyLyric.title = this.current() ? '将该链接对应歌词套用到当前播放歌曲' : '先播放一首歌曲后即可套用歌词';
        }

        button('原平台打开', () => this.api.open(source.key));
        button('移除', async () => render(await this.api.remove(source.key)));
        list.append(row);
      }
    };

    host.querySelector<HTMLFormElement>('.online-source-form')!.onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const submit = form.querySelector('button')!;
      submit.disabled = true;
      void task(async () => {
        render(await this.api.add(String(data.get('url')), String(data.get('title'))));
        form.reset();
        status.textContent = t('链接已保存');
      }).finally(() => (submit.disabled = false));
    };

    await task(async () => {
      const items = await this.api.list();
      if (host.isConnected) render(items);
    });
  }
}
