import { pickProfileAvatar } from './profile-menu.js';
import type { SourceId } from '../online/source-routing.js';
import type { NeteaseTrack } from '../../shared/netease.js';

/** 挂载「我的主页」：只保留头像与标题；网易云 / QQ / 酷狗已移除，YouTube Music 面板由 app.ts 接在下方。 */
export function mountProfileView(
  host: HTMLElement,
  _play: (platform: SourceId, tracks: NeteaseTrack[], index: number) => void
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
  host.append(hero);
}
