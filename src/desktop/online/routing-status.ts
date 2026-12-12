import type {PlatformAccountStatus} from '../../shared/platform-accounts.js';
import type {SourceId} from './source-routing.js';
export const sourceNames:Record<SourceId,string>={qq:'QQ 音乐',netease:'网易云音乐',kugou:'酷狗音乐',ytmusic:'YouTube Music'};
/** 状态网络异常不等于退出账号；仅主进程确认仍有会话时允许尝试，实际音频权限仍由取流校验。 */
export function canTryPlatform(status:PlatformAccountStatus):boolean{
 return status.loggedIn===true||(status.hasSession===true&&!!status.statusError);
}
/** 不透传接口原始异常/Cookie，只发布固定、可读的失败分类。 */
export function routingReason(error:unknown):string{
 const text=error instanceof Error?error.message:String(error??'');
 if(/凭证无法读取/.test(text))return '本机登录凭证无法读取，请重新登录';
 if(/试听/.test(text))return '仅提供试听';
 if(/会员|版权|权限/.test(text))return '完整音源权限不足';
 if(/登录|会话|账号/.test(text))return '账号会话不可用';
 if(/timeout|超时/i.test(text))return '请求超时';
 return '接口或网络暂不可用';
}
