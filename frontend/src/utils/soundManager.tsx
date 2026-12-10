import bgmAudio from "../assets/bgm.mp3";
import quizBgm from "../assets/quiz.mp3";
import clickAudio from "../assets/click.mp3";

let bgm: HTMLAudioElement | null = null;
let mode: "lobby" | "quiz" | null = null;
let click: HTMLAudioElement | null = null;

let bgmVolume = 1.0;
let sfxVolume = 1.0;

export const setVolumeLevels = ({
  overallSound,
  bgmVol,
  sfxVol
}: {
  overallSound: number;
  bgmVol: number;
  sfxVol: number;
}) => {
  bgmVolume = (overallSound / 100) * (bgmVol / 100);
  sfxVolume = (overallSound / 100) * (sfxVol / 100);

  if (bgm) {
    bgm.volume = bgmVolume;
  }
};

const GESTURE_EVENTS = ["pointerup", "keydown"] as const;

const disarmGestureRetry = () => {
  GESTURE_EVENTS.forEach((e) => document.removeEventListener(e, retryBGM));
};

const retryBGM = () => {
  disarmGestureRetry();
  playBGM(mode);
};

// Browsers block autoplay until a user gesture: retry once on the first one
// (pointerup, not pointerdown: a touch only counts as a gesture when it ends).
// addEventListener ignores a listener that is already registered, so arming twice is safe.
const armGestureRetry = () => {
  GESTURE_EVENTS.forEach((e) => document.addEventListener(e, retryBGM));
};

export const playBGM = (modeSelected) => {
  if (!bgm || mode !== modeSelected) {
    mode = modeSelected;
    bgm = new Audio(modeSelected === "Lobby" ? bgmAudio : quizBgm);
    bgm.loop = true;
    bgm.volume = bgmVolume;
  }

  if (bgmVolume === 0) {
    return;
  }

  if (bgm.paused) {
    bgm.play().catch((err) => {
      console.warn("BGM playback blocked:", err);
      if (err?.name === "NotAllowedError") {
        armGestureRetry();
      }
    });
  }
};

export const stopBGM = () => {
  disarmGestureRetry();
  if (bgm) {
    bgm.pause();
  }
};

export const playClickSound = () => {
  if (!click) {
    click = new Audio(clickAudio);
  } else {
    click.pause();
    click.currentTime = 0;
  }
  click.volume = sfxVolume;
  click.play().catch((err) => console.warn("Click sound error:", err));
};
