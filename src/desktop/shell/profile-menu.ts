import { cropProfileAvatar } from './profile-avatar-crop.js';
import { t } from '../localization/i18n.js';

const AVATAR_KEY = 'desktop-custom-avatar';
const FALLBACK_AVATAR = 'assets/avatar.jpg';

/** 广播头像更新，让顶栏与「我的主页」大头像同步刷新。 */
function syncAllAvatars(src: string) {
  document.querySelectorAll<HTMLImageElement>('.brand-avatar, .profile-portrait').forEach(img => {
    img.src = src;
  });
}

/** 打开文件选择器并进入 1:1 裁剪流程，保存新头像到本地。 */
export function pickProfileAvatar(onError?: (message: string) => void) {
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = 'image/png,image/jpeg,image/webp,image/gif';
  file.onchange = () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    if (!chosen.type.startsWith('image/') || chosen.size > 10 * 1024 * 1024) {
      onError?.(t('请选择不超过 10 MB 的图片'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => onError?.(t('无法读取图片'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => onError?.(t('图片无法打开'));
      image.onload = () => {
        cropProfileAvatar(image, value => {
          localStorage.setItem(AVATAR_KEY, value);
          syncAllAvatars(value);
        });
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(chosen);
  };
  file.click();
}

/**
 * 挂载左上角头像入口：
 * - 左键直接进入「我的主页」（不触发登录状态检查，零网络等待）；
 * - 右键或 Shift+F10 打开轻量头像管理菜单（仅更换/恢复头像）。
 */
export function mountProfileMenu(openAccount: () => void): void {
  const avatar = document.querySelector<HTMLImageElement>('.brand-avatar');
  if (!avatar) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'profile-avatar-button';
  button.title = t('我的主页') + '（右键更换头像）';
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-expanded', 'false');
  avatar.before(button);
  button.append(avatar);
  avatar.alt = '';
  avatar.src = localStorage.getItem(AVATAR_KEY) || FALLBACK_AVATAR;

  const menu = document.createElement('div');
  menu.className = 'profile-menu';
  menu.hidden = true;
  menu.id = 'profile-menu';
  button.setAttribute('aria-controls', menu.id);
  button.after(menu);

  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  status.hidden = true;
  const openHome = document.createElement('button');
  openHome.type = 'button';
  openHome.textContent = t('我的主页');
  const upload = document.createElement('button');
  upload.type = 'button';
  upload.textContent = t('更换头像');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = t('恢复默认头像');
  menu.append(status, openHome, upload, reset);

  const close = () => {
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    status.hidden = true;
    status.textContent = '';
  };

  const showAvatarMenu = () => {
    status.hidden = true;
    status.textContent = '';
    reset.hidden = !localStorage.getItem(AVATAR_KEY);
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
  };

  // 左键直接进主页，不查登录态
  button.onclick = () => {
    close();
    openAccount();
  };

  // 右键 / 键盘菜单打开轻量头像管理
  button.oncontextmenu = event => {
    event.preventDefault();
    if (!menu.hidden) close();
    else showAvatarMenu();
  };
  button.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      showAvatarMenu();
    }
  });

  openHome.onclick = () => {
    close();
    openAccount();
  };
  upload.onclick = () => {
    close();
    pickProfileAvatar(msg => {
      status.textContent = msg;
      status.hidden = false;
      menu.hidden = false;
      button.setAttribute('aria-expanded', 'true');
    });
  };
  reset.onclick = () => {
    localStorage.removeItem(AVATAR_KEY);
    syncAllAvatars(FALLBACK_AVATAR);
    close();
  };

  document.addEventListener('pointerdown', event => {
    if (!button.contains(event.target as Node) && !menu.contains(event.target as Node)) close();
  });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      close();
      button.focus();
    }
  });
}
