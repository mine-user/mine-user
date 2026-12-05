import model3Json from '@/vendor/live2d/assets/character/character.model3.json';
import displayInfoUrl from '@/vendor/live2d/assets/character/character.cdi3.json?url';
import mocUrl from '@/vendor/live2d/assets/character/character.moc3?url';
import idleMotionUrl from '@/vendor/live2d/assets/character/character.motion3.json?url';
import physicsUrl from '@/vendor/live2d/assets/character/character.physics3.json?url';
import textureUrl from '@/vendor/live2d/assets/character/character.2048/texture_00.webp?url';

export const createLive2DModelSettings = () => ({
  ...model3Json,
  url: window.location.href,
  FileReferences: {
    ...model3Json.FileReferences,
    Moc: mocUrl,
    Textures: [textureUrl],
    Physics: physicsUrl,
    DisplayInfo: displayInfoUrl,
    Motions: {
      ...model3Json.FileReferences.Motions,
      Idle: [
        {
          ...model3Json.FileReferences.Motions.Idle[0],
          File: idleMotionUrl,
        },
      ],
    },
  },
});
