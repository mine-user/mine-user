/** 本地音乐胶囊配置。 */

export interface MusicTrack {
  title: string;
  artist?: string;
  /** 同源静态音频地址，例如 /music/song.mp3 */
  src: string;
  /** 同源静态封面地址；留空时显示默认音符图标 */
  cover?: string;
  /** 内嵌 LRC 歌词 */
  lyrics?: string;
}

/** 本地曲目列表。把文件放入 public/music，并在此配置相对站点地址。 */
export const SITE_MUSIC_TRACKS: readonly MusicTrack[] = [];
