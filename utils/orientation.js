import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// 구버전 앱에 회전 모듈이 없으면 Metro가 모듈 로딩 오류를 치명적 오류로 보고하기 전에 건너뛴다.
export const getScreenOrientation = () => {
  if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExpoScreenOrientation')) return null;
  return require('expo-screen-orientation');
};

// iPad는 전체 화면과 창 모드 모두에서 시스템이 정한 크기·방향을 따른다.
export const followsSystemOrientation = Platform.OS === 'ios' && Platform.isPad;

export const isLayoutReadyForOrientation = (width, height, orientation) => (
  width > 0 && height > 0 && (followsSystemOrientation || (
    orientation === 'LANDSCAPE' ? width > height : height >= width
  ))
);

// 방향 잠금·해제는 비동기라 연속 호출 시 적용 순서가 뒤섞일 수 있어 큐로 직렬화한다
let orientationQueue = Promise.resolve();
let orientationSeq = 0;

// 화면 전환용: 아직 실행 전인 이전 요청은 건너뛰고 마지막 요청만 적용한다
export const enqueueOrientation = (task) => {
  const seq = ++orientationSeq;
  orientationQueue = orientationQueue.then(() => (seq === orientationSeq ? Promise.resolve().then(task).catch(() => false) : false));
  return orientationQueue;
};

// 버튼 등 사용자 조작용: 요청 순서대로 모두 적용한다
export const runOrientation = (task) => {
  orientationQueue = orientationQueue.then(task).catch(() => {});
  return orientationQueue;
};

export const lockOrientation = (orientation) => {
  try {
    const ScreenOrientation = getScreenOrientation();
    if (!ScreenOrientation) return Promise.resolve(false);
    const { OrientationLock, lockAsync, getOrientationLockAsync } = ScreenOrientation;
    const target = followsSystemOrientation
      ? OrientationLock.ALL
      : (orientation === 'LANDSCAPE' ? OrientationLock.LANDSCAPE : OrientationLock.PORTRAIT_UP);
    return enqueueOrientation(async () => {
      await lockAsync(target);
      return (await getOrientationLockAsync()) === target;
    });
  } catch {
    return Promise.resolve(false);
  }
};
