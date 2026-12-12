import { t } from '../localization/i18n.js';
import { loadSourceOrder, type SourceId } from '../online/source-routing.js';
import type { CollectionApi } from '../../shared/collection.js';
import type { MediaRecord } from '../../shared/library.js';
import type { NeteaseTrack } from '../../shared/netease.js';
import type { OnlineSourcesApi } from '../../shared/online-sources.js';

const SOURCE_NAMES: Record<SourceId, string> = {
  netease: '网易云',
  qq: 'QQ 音乐',
  kugou: '酷狗',
  ytmusic: 'YouTube Music',
};

export interface UnifiedOnlineTrack {
  platform: SourceId;
  id: string;
  title: string;
  artist: string;
  album?: string;
  cover?: string;
}

export interface UnifiedSearchOptions {
  container: HTMLElement;
  toggle: HTMLButtonElement;
  field: HTMLInputElement;
  closeButton: HTMLButtonElement;
  results: HTMLElement;
  getRecords: () => MediaRecord[];
  collection: CollectionApi;
  sourcesApi: OnlineSourcesApi;
  onPlayLocal: (item: MediaRecord, queue: MediaRecord[]) => void;
  onPlayOnline: (platform: SourceId, tracks: NeteaseTrack[], index: number) => void;
  onNotify: (message: string) => void;
}

/** 清洗 Electron IPC 报错前缀，仅保留可读提示，避免暴露内部调用细节。 */
function cleanSearchError(error: unknown): string {
  const raw = error instanceof Error ? error.message : '';
  const cleaned = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '').trim();
  return cleaned || '暂不可用';
}

/**
 * 按用户自定义的音源优先级顺序，查询第一个已接入且返回结果的在线平台。
 * 若排在前面的平台未登录或检索失败，会保留脱敏后的可读跳过原因，方便界面透明提示用户。
 */
export async function searchOnlineByPriority(
  query: string,
  collection: CollectionApi,
  order: SourceId[] = loadSourceOrder()
): Promise<{
  platform: SourceId | null;
  tracks: UnifiedOnlineTrack[];
  skipped: SourceId[];
  skippedReasons: Partial<Record<SourceId, string>>;
  order: SourceId[];
}> {
  const skipped: SourceId[] = [];
  const skippedReasons: Partial<Record<SourceId, string>> = {};
  for (const platform of order) {
    if (platform === 'netease') {
      let items;
      try {
        items = await collection.searchPlatformLyrics('netease', query, '');
      } catch (error) {
        skipped.push(platform);
        skippedReasons[platform] = cleanSearchError(error);
        continue;
      }
      const valid = items
        .filter(item => /^\d{1,20}$/.test(item.id))
        .map(item => ({
          platform: 'netease' as const,
          id: item.id,
          title: item.title,
          artist: item.artist,
          album: item.album,
          cover: item.cover,
        }));
      if (valid.length) return { platform, tracks: valid, skipped, skippedReasons, order };
      skipped.push(platform);
      skippedReasons[platform] = '未找到匹配歌曲';
      continue;
    }

    // 按用户顺位直接调用已接入的 QQ / 酷狗主进程检索接口
    const platformSearch = window.platformAccounts?.search;
    if (typeof platformSearch === 'function') {
      try {
        const items = await platformSearch(platform, query);
        if (items.length) {
          return {
            platform,
            tracks: items.map(item => ({ ...item, platform })),
            skipped,
            skippedReasons,
            order,
          };
        }
        skipped.push(platform);
        skippedReasons[platform] = '未找到匹配歌曲';
      } catch (error) {
        skipped.push(platform);
        skippedReasons[platform] = cleanSearchError(error);
      }
    } else {
      skipped.push(platform);
      skippedReasons[platform] = '尚未接入搜索';
    }
  }
  return { platform: null, tracks: [], skipped, skippedReasons, order };
}

/** 挂载顶部一体化搜索栏：实时搜索本地歌曲 + 按用户音源优先级搜索在线歌曲。 */
export function mountUnifiedSearch(options: UnifiedSearchOptions) {
  const { container, toggle, field, closeButton, results } = options;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let searchGeneration = 0;

  const close = () => {
    clearTimeout(searchTimer);
    searchGeneration++;
    container.dataset.open = 'false';
    toggle.setAttribute('aria-expanded', 'false');
    field.disabled = closeButton.disabled = true;
    results.hidden = true;
    field.value = '';
  };

  const openAndFocus = (initialQuery = '') => {
    container.dataset.open = 'true';
    toggle.setAttribute('aria-expanded', 'true');
    field.disabled = closeButton.disabled = false;
    if (initialQuery) {
      field.value = initialQuery;
      void runSearch(true);
    }
    field.focus();
  };

  const renderSectionHead = (label: string, hint?: string) => {
    const head = document.createElement('div');
    head.className = 'search-section-head';
    const title = document.createElement('span');
    title.textContent = label;
    head.append(title);
    if (hint) {
      const small = document.createElement('small');
      small.textContent = hint;
      head.append(small);
    }
    return head;
  };

  const runSearch = async (immediateOnline = false) => {
    const raw = field.value.trim();
    const term = raw.normalize('NFKC').toLocaleLowerCase();
    clearTimeout(searchTimer);
    const token = ++searchGeneration;

    results.replaceChildren();
    results.hidden = !term;
    if (!term) return;

    // 1. 本地歌曲区（零延迟实时过滤）
    const records = options.getRecords();
    const localMatches = records.filter(
      item => item.kind === 'audio' && item.name.normalize('NFKC').toLocaleLowerCase().includes(term)
    );
    const localBlock = document.createElement('div');
    localBlock.className = 'search-group';
    localBlock.append(renderSectionHead(t('本地歌曲'), localMatches.length ? `${localMatches.length} 首` : undefined));
    if (!localMatches.length) {
      const empty = document.createElement('p');
      empty.className = 'search-empty';
      empty.textContent = t('本地暂无匹配歌曲');
      localBlock.append(empty);
    } else {
      const playableQueue = records.filter(row => row.kind === 'audio' && !row.missing);
      for (const item of localMatches.slice(0, 8)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'search-hit';
        button.disabled = item.missing;
        button.textContent = item.name;
        button.onclick = () => {
          options.onPlayLocal(item, playableQueue);
          close();
        };
        localBlock.append(button);
      }
    }

    // 2. 在线歌曲区（遵循用户在「我的主页」设定的音源优先级）
    const order = loadSourceOrder();
    const onlineBlock = document.createElement('div');
    onlineBlock.className = 'search-group';
    onlineBlock.append(
      renderSectionHead('在线歌曲', `顺位：${order.map(id => SOURCE_NAMES[id]).join(' → ')}`)
    );
    const statusLine = document.createElement('p');
    statusLine.className = 'search-empty';
    statusLine.textContent = '按顺位查找在线歌曲…';
    onlineBlock.append(statusLine);
    results.append(localBlock, onlineBlock);

    const fetchOnline = async () => {
      try {
        const res = await searchOnlineByPriority(raw, options.collection, order);
        if (!results.isConnected || token !== searchGeneration) return;
        statusLine.remove();

        if (res.skipped.length) {
          const fallbackHint = document.createElement('p');
          fallbackHint.className = 'search-fallback-note';
          const skippedDetail = res.skipped
            .map(id => {
              const reason = res.skippedReasons[id];
              return reason ? `${SOURCE_NAMES[id]}（${reason}）` : SOURCE_NAMES[id];
            })
            .join('、');
          fallbackHint.textContent = res.platform
            ? `${skippedDetail}，已按顺位自动转由${SOURCE_NAMES[res.platform]}检索`
            : `${skippedDetail}，请检查登录状态或网络`;
          onlineBlock.append(fallbackHint);
        }

        if (!res.tracks.length || !res.platform) {
          const empty = document.createElement('p');
          empty.className = 'search-empty';
          empty.textContent = '没有找到匹配的在线歌曲，可尝试换个关键词。';
          onlineBlock.append(empty);
          return;
        }

        const asNeteaseTracks: NeteaseTrack[] = res.tracks.map(item => ({
          id: item.id,
          title: item.title,
          artist: item.artist,
          album: item.album,
        }));

        for (const [idx, item] of res.tracks.slice(0, 12).entries()) {
          const row = document.createElement('div');
          row.className = 'search-online-row';
          const playBtn = document.createElement('button');
          playBtn.type = 'button';
          playBtn.className = 'search-online-main';
          const titleEl = document.createElement('strong');
          titleEl.textContent = item.title;
          const metaEl = document.createElement('small');
          metaEl.textContent = [SOURCE_NAMES[item.platform], item.artist, item.album].filter(Boolean).join(' · ');
          playBtn.append(titleEl, metaEl);
          playBtn.onclick = () => {
            options.onPlayOnline(item.platform, asNeteaseTracks, idx);
            close();
          };
          row.append(playBtn);

          if (item.platform === 'netease') {
            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.className = 'quiet search-online-save';
            saveBtn.textContent = '收藏';
            saveBtn.onclick = event => {
              event.stopPropagation();
              saveBtn.disabled = true;
              void options.sourcesApi
                .add(`https://music.163.com/#/song?id=${item.id}`, `${item.title} · ${item.artist}`)
                .then(() => {
                  saveBtn.textContent = '已藏';
                  options.onNotify(`已收藏链接：${item.title}`);
                })
                .catch(() => {
                  saveBtn.disabled = false;
                  options.onNotify('收藏链接失败，请稍后重试。');
                });
            };
            row.append(saveBtn);
          }
          onlineBlock.append(row);
        }
      } catch {
        if (!results.isConnected || token !== searchGeneration) return;
        statusLine.textContent = '在线检索失败，请检查网络或登录状态。';
      }
    };

    if (immediateOnline) {
      void fetchOnline();
    } else {
      searchTimer = setTimeout(() => void fetchOnline(), 320);
    }
  };

  toggle.onclick = () => {
    if (container.dataset.open === 'true') {
      close();
      toggle.focus();
      return;
    }
    openAndFocus();
  };
  closeButton.onclick = () => {
    close();
    toggle.focus();
  };
  field.oninput = () => void runSearch(false);
  field.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void runSearch(true);
    }
  });
  container.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      toggle.focus();
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!container.contains(event.target as Node)) close();
  });

  return { open: openAndFocus, close };
}
