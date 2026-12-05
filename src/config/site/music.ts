/** 本地音乐胶囊对播放器公开的曲目格式。 */

export interface MusicTrack {
  title: string;
  artist?: string;
  /** 同源静态音频地址 */
  src: string;
  /** 同源静态封面地址；未设置时显示默认音符图标 */
  cover?: string;
  /** 内嵌 LRC 歌词 */
  lyrics?: string;
}

interface LocalMusicEntry {
  title: string;
  file: string;
  artist?: string;
  coverFile?: string;
  lyrics?: string;
}

const MUSIC_DIRECTORY = '/music';

/** 按此数组的顺序播放；file 和 coverFile 都相对于 public/music。 */
const LOCAL_MUSIC_ENTRIES: readonly LocalMusicEntry[] = [
  {
    title: '晨间微光',
    artist: '原创合成示例',
    file: 'morning-glow.wav',
    coverFile: 'morning-glow.svg',
  },
  {
    title: '星夜漫游',
    artist: '原创合成示例',
    file: 'starlit-drift.wav',
    coverFile: 'starlit-drift.svg',
  },
  {
    title: '雨后漫步',
    artist: '原创合成示例',
    file: 'after-rain.wav',
    coverFile: 'after-rain.svg',
  },
];

export const SITE_MUSIC_TRACKS: readonly MusicTrack[] = LOCAL_MUSIC_ENTRIES.map(
  ({ file, coverFile, ...track }) => ({
    ...track,
    src: `${MUSIC_DIRECTORY}/${file}`,
    ...(coverFile ? { cover: `${MUSIC_DIRECTORY}/${coverFile}` } : {}),
  }),
);
