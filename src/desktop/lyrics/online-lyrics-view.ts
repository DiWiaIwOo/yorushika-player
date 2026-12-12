import { formatText } from '../localization/i18n.js';
import { translateMarkup } from '../localization/i18n.js';
import { t } from '../localization/i18n.js';
import { enhanceSelect } from '../components/soft-select.js';
import type { CollectionApi, Lyrics } from '../../shared/collection.js';

export function onlineLyricsForm(api: CollectionApi, id: string, title: string, save: (lyrics: Lyrics) => void): HTMLElement {
  const section = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = t('在线查找歌词');
  section.append(summary);

  const note = document.createElement('p');
  note.className = 'lyric-hint';
  note.textContent = t('向选择的来源发送歌曲名与歌手，不发送媒体文件。选择结果后将替换该来源提供的歌词语言；其他语言保持原样。');
  section.append(note);

  // 自动拆分“歌手 - 歌名”，避免非乐队曲目（如 n-buna / suis 个人或合作曲）错误预填ヨルシカ
  const sep = title.indexOf(' - ');
  const defaultArtist = sep > 0 ? title.slice(0, sep).trim() : 'ヨルシカ';
  const defaultSong = sep > 0 ? title.slice(sep + 3).trim() : title;

  const form = document.createElement('form');
  form.className = 'lyric-controls';
  const track = document.createElement('input');
  track.className = 'search';
  track.value = defaultSong;
  track.placeholder = t('歌曲名');
  track.setAttribute('aria-label', t('歌曲名'));
  track.required = true;
  track.maxLength = 200;

  const artist = document.createElement('input');
  artist.className = 'search';
  artist.value = defaultArtist;
  artist.setAttribute('aria-label', t('歌手'));
  artist.maxLength = 200;

  const source = document.createElement('select');
  source.setAttribute('aria-label', t('歌词来源'));
  source.innerHTML = translateMarkup('<option value="netease">网易云音乐</option><option value="lrclib">LRCLIB</option>');

  const button = document.createElement('button');
  button.className = 'primary';
  button.textContent = t('查找');
  form.append(source, track, artist, button);
  section.append(form);
  enhanceSelect(source);

  const result = document.createElement('div');
  result.setAttribute('role', 'status');
  section.append(result);

  form.onsubmit = async event => {
    event.preventDefault();
    button.disabled = true;
    result.textContent = t('正在查找…');
    try {
      const provider = source.value as 'netease' | 'qq' | 'lrclib';
      const candidates =
        provider === 'lrclib'
          ? (await api.searchLyrics(track.value, artist.value)).map(c => ({ ...c, id: String(c.id), cover: '' }))
          : await api.searchPlatformLyrics(provider, track.value, artist.value);
      if (!section.isConnected) return;
      result.replaceChildren();
      if (!candidates.length) result.textContent = t('没有找到歌词，请修改歌曲名或歌手后重试。');
      for (const candidate of candidates) {
        const row = document.createElement('div');
        row.className = 'online-candidate';
        const name = document.createElement('p');
        name.textContent = `${candidate.title} · ${candidate.artist} · ${candidate.album || '未知专辑'}`;
        const feedback = document.createElement('p');
        feedback.className = 'lyric-hint';
        feedback.setAttribute('role', 'status');
        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'quiet';
        use.textContent = t('使用此歌词');
        use.onclick = async () => {
          use.disabled = true;
          feedback.textContent = '';
          try {
            const lyrics =
              provider === 'lrclib'
                ? await api.applyOnlineLyrics(id, Number(candidate.id))
                : await api.applyPlatformLyrics(provider, id, candidate.id);
            if (section.isConnected) {
              use.textContent = t('歌词已保存');
              save(lyrics);
            }
          } catch (error) {
            feedback.textContent = t('歌词获取失败：') + (error as Error).message.replace(/^Error invoking remote method '[^']+': Error: /, '');
            use.disabled = false;
          }
        };
        row.append(name, use);
        if (candidate.cover) {
          const cover = document.createElement('button');
          cover.type = 'button';
          cover.className = 'quiet';
          cover.textContent = t('使用此封面');
          cover.onclick = async () => {
            try {
              cover.disabled = true;
              feedback.textContent = '';
              await api.setCover(id, candidate.cover);
              window.dispatchEvent(new CustomEvent('cover-changed', { detail: id }));
              cover.textContent = t('封面已保存');
            } catch (error) {
              feedback.textContent = t('封面保存失败：') + (error as Error).message.replace(/^Error invoking remote method '[^']+': Error: /, '');
              cover.disabled = false;
            }
          };
          row.append(cover);
        }
        row.append(feedback);
        result.append(row);
      }
    } catch (error) {
      result.textContent = formatText('查找失败：{1}。可切换其他来源重试。', (error as Error).message.replace(/^Error invoking remote method '[^']+': Error: /, ''));
    } finally {
      button.disabled = false;
    }
  };
  return section;
}
