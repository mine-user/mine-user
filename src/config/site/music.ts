/** 音乐胶囊在线歌单配置：对接 QQ 音乐，曲目由服务端按需拉取，浏览器直连 CDN 播放。 */

export interface MusicTrack {
  /** QQ 音乐 songmid，用于拉取播放链接与歌词 */
  songmid: string;
  title: string;
  artist?: string;
  album?: string;
  /** 封面直链（QQ 图床 y.gtimg.cn）；未设置时显示默认音符图标 */
  cover?: string;
  /**
   * 付费类型：来源 QQ 歌单 song.pay.pay_play。
   * 'vip' = 需会员才能播放（pay_play === 1），'free' = 免费。
   * 读不到该字段时保守归为 free，避免误标会员。
   */
  fee?: 'vip' | 'free';
}

export type MusicQuality = 'm4a' | '128' | '320' | 'ape' | 'flac';

export const SITE_MUSIC = {
  /** 关闭后播放器不在页面渲染，/api/music/* 也会返回 404 */
  enabled: true,
  /** QQ 音乐歌单 ID（纯数字）：在歌单页 URL 的 disstid 参数中获取 */
  playlistId: '1795932187',
  /** 音质：128 / 320 / m4a 免费；ape / flac 需配置 QQ_MUSIC_COOKIE（VIP 账号） */
  quality: '128',
} as const;
