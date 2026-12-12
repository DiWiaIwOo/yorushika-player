import { t } from '../localization/i18n.js';

interface TourStep {
  selector: string;
  title: string;
  body: string;
  placement?: 'right' | 'bottom' | 'top' | 'left';
}

const TOUR_STEPS: ReadonlyArray<TourStep> = [
  {
    selector: '.profile-avatar-button',
    title: '个人主页与头像',
    body: '左键点击左上角头像进入「我的个人主页」，统一查看你的私人歌单、听歌概览与多平台账号状态；右键头像可随时更换头像或管理主页。',
    placement: 'bottom',
  },
  {
    selector: '#search-toggle',
    title: '全局歌曲搜索',
    body: '点击这枚夜鹿之眼，即可一键检索本地曲库与 YouTube Music 歌曲。',
    placement: 'bottom',
  },
  {
    selector: '#navigation button[data-route="home"]',
    title: '首页与「留住那一句」',
    body: '集中展示最近常听、音源状态与你收藏的歌词书签；点击书签可直接跳到那一句继续聆听。',
    placement: 'right',
  },
  {
    selector: '#navigation button[data-route="catalog"]',
    title: '专辑与作品目录',
    body: '按发行时间线或卡片浏览夜鹿全部专辑与单曲，点开即可查看曲目与关联版本。',
    placement: 'right',
  },
  {
    selector: '#navigation button[data-route="videos"]',
    title: 'MV 与现场放映厅',
    body: '以胶片放映厅形式管理与播放本地 MV、Live 现场及官方视频。',
    placement: 'right',
  },
  {
    selector: '#navigation button[data-route="playlists"]',
    title: '我的歌单 · 文学书册',
    body: '支持「书册」与「书脊」双视图整理私藏歌单，可拖拽排书、悬停预览曲目，点击末尾虚线书即可新编一册。',
    placement: 'right',
  },
  {
    selector: '#navigation button[data-route="online"]',
    title: '在线链接',
    body: '登录 B 站账号、收藏视频链接；YouTube Music 在「我的主页」登录。本地文件可在上方的「导入与整理」中统一管理。',
    placement: 'right',
  },
  {
    selector: '#navigation button[data-route="story"]',
    title: '故事时间线',
    body: '沿着夜鹿专辑背后的书信、物语与随听特典慢慢阅读，并可书写自己的个人故事。',
    placement: 'right',
  },
  {
    selector: '#navigation button[data-route="gallery"]',
    title: '美术馆画廊',
    body: '按原比例错落挂墙收藏官方封面、同人图与展览画作，点开即可进入暗房「凝视」大图模式。',
    placement: 'right',
  },
  {
    selector: '#mini-mode',
    title: '精简小窗',
    body: '点「精简」按钮可切换为轻量悬浮播放窗。',
    placement: 'bottom',
  },
  {
    selector: '#settings',
    title: '专属主题与个性化设置',
    body: '切换「春泥棒」「雨与卡布奇诺」「蓝调夜色」「負け犬にアンコールはいらない」「原稿墨流」等氛围主题，并自定义歌词字号与颜色。',
    placement: 'bottom',
  },
  {
    selector: '#open-player',
    title: '进入沉浸播放页',
    body: '点击左下角封面展开完整播放页；右上角模式钮可切换「默认 / 故事 / 窗边 / 胶片 / 墨流」等主题专属沉浸场景。',
    placement: 'top',
  },
];

/**
 * 交互式界面功能聚焦导览（Spotlight Tour）：
 * 仅由「设置 → 常规 → 界面引导」手动触发，绝不在启动时自动拦截；
 * 实时高亮真实功能入口并附带指向说明卡，支持键盘方向键与 Esc。
 */
export function showOnboarding(): void {
  if (document.querySelector('.tour-root')) return;

  // 过滤当前窗口中真实存在且可见的功能入口
  const activeSteps = TOUR_STEPS.filter(step => {
    const el = document.querySelector<HTMLElement>(step.selector);
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
  if (!activeSteps.length) return;

  let index = 0;

  const root = document.createElement('div');
  root.className = 'tour-root';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', t('界面功能引导'));

  const spotlight = document.createElement('div');
  spotlight.className = 'tour-spotlight';

  const card = document.createElement('div');
  card.className = 'tour-card';

  const kicker = document.createElement('div');
  kicker.className = 'tour-kicker';
  const title = document.createElement('h3');
  title.className = 'tour-title';
  const body = document.createElement('p');
  body.className = 'tour-body';

  const footer = document.createElement('div');
  footer.className = 'tour-actions';
  const skipBtn = document.createElement('button');
  skipBtn.type = 'button';
  skipBtn.className = 'quiet tour-skip';
  skipBtn.textContent = t('跳过');

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'quiet';
  prevBtn.textContent = t('上一步');

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'primary';

  footer.append(skipBtn, prevBtn, nextBtn);
  card.append(kicker, title, body, footer);
  root.append(spotlight, card);
  document.body.append(root);

  const cleanup = () => {
    localStorage.setItem('onboarding-complete', 'true');
    window.removeEventListener('resize', position);
    window.removeEventListener('keydown', onKeyDown, true);
    root.remove();
  };

  const position = () => {
    const step = activeSteps[index];
    const target = document.querySelector<HTMLElement>(step.selector);
    if (!target) return;
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    const r = target.getBoundingClientRect();
    const pad = 6;
    const sx = Math.max(4, r.left - pad);
    const sy = Math.max(4, r.top - pad);
    const sw = Math.min(window.innerWidth - 8, r.width + pad * 2);
    const sh = Math.min(window.innerHeight - 8, r.height + pad * 2);

    spotlight.style.left = `${sx}px`;
    spotlight.style.top = `${sy}px`;
    spotlight.style.width = `${sw}px`;
    spotlight.style.height = `${sh}px`;

    // 计算说明卡位置并自动钳制在视口安全范围内，避免溢出裁切
    const cardW = card.offsetWidth || 320;
    const cardH = card.offsetHeight || 176;
    const gap = 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let cx = sx + sw + gap;
    let cy = sy;

    if (step.placement === 'bottom') {
      cx = sx + sw / 2 - cardW / 2;
      cy = sy + sh + gap;
    } else if (step.placement === 'top') {
      cx = sx;
      cy = sy - cardH - gap;
    } else if (step.placement === 'left') {
      cx = sx - cardW - gap;
      cy = sy;
    } else {
      // 默认优先放右侧，空间不足自动折到下方或左侧
      if (cx + cardW > vw - 16) {
        cx = sx - cardW - gap;
      }
      if (cx < 16) {
        cx = sx;
        cy = sy + sh + gap;
      }
    }

    cx = Math.max(16, Math.min(vw - cardW - 16, cx));
    cy = Math.max(16, Math.min(vh - cardH - 16, cy));
    card.style.left = `${Math.round(cx)}px`;
    card.style.top = `${Math.round(cy)}px`;
  };

  const render = () => {
    const step = activeSteps[index];
    kicker.textContent = `GUIDE · ${String(index + 1).padStart(2, '0')} / ${String(activeSteps.length).padStart(2, '0')}`;
    title.textContent = t(step.title);
    body.textContent = t(step.body);
    prevBtn.disabled = index === 0;
    nextBtn.textContent = index === activeSteps.length - 1 ? t('完成') : t('下一步');
    requestAnimationFrame(position);
    nextBtn.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cleanup();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (index < activeSteps.length - 1) {
        index++;
        render();
      } else {
        cleanup();
      }
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      index--;
      render();
    }
  };

  skipBtn.onclick = cleanup;
  prevBtn.onclick = () => {
    if (index > 0) {
      index--;
      render();
    }
  };
  nextBtn.onclick = () => {
    if (index < activeSteps.length - 1) {
      index++;
      render();
    } else {
      cleanup();
    }
  };
  root.onclick = event => {
    if (event.target === root) cleanup();
  };

  window.addEventListener('resize', position);
  window.addEventListener('keydown', onKeyDown, true);
  render();
}
