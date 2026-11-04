import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  ImageBackground,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  Switch,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import {
  normalize,
  formatReferenceByChapter,
  wordDataById,
  averageDifficulty,
  formatMapTitle,
  getFilledCellCount,
  getOpenCellCount,
} from '../utils';
import AnswerCard from './AnswerCard';
import HandwrittenText from '../components/HandwrittenText';
import { scaleFont, useContentMaxWidth, useUiScale } from '../utils/responsive';

const BG_IMAGE = require('../assets/BG.png');

const isLocalhost = Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1'].includes(window.location.hostname);

const webPath = Platform.OS === 'web' &&
  typeof window !== 'undefined'
  ? (window.location.pathname + (window.location.hash || ''))
  : '';

const getMasterModeFromStorage = () => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try { return localStorage.getItem('masterMode') === '1'; } catch { return false; }
};

const isMasterMode = Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  (isLocalhost || webPath.includes('/master') || getMasterModeFromStorage());

const BURST_PARTICLES = [0, 60, 120, 180, 240, 300];

function CellBurst({ size }) {
  const ring = useRef(new Animated.Value(0)).current;
  const sparks = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(ring, { toValue: 1, duration: 550, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    Animated.timing(sparks, { toValue: 1, duration: 500, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, []);

  const half = size / 2;
  const ringSize = size * 1.1;
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
      <Animated.View
        style={{
          position: 'absolute',
          width: ringSize,
          height: ringSize,
          borderRadius: ringSize / 2,
          borderWidth: 2.5,
          borderColor: '#e8a13c',
          opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
          transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.9] }) }],
        }}
      />
      {BURST_PARTICLES.map((angle) => {
        const rad = (angle * Math.PI) / 180;
        const dist = size * 0.9;
        return (
          <Animated.View
            key={angle}
            style={{
              position: 'absolute',
              left: half - 2,
              top: half - 2,
              width: 4,
              height: 4,
              borderRadius: 2,
              backgroundColor: '#e8a13c',
              opacity: sparks.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.8, 0] }),
              transform: [
                { translateX: sparks.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(rad) * dist] }) },
                { translateY: sparks.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(rad) * dist] }) },
                { scale: sparks.interpolate({ inputRange: [0, 1], outputRange: [1.4, 0.2] }) },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

function PuzzleScreen({ crosswordMap, onBack, initialAnswers, onAnswersChange, hintPoints, hintedSlots, onUseHint, masterMode, onToggleMasterMode }) {
  const prevMapIdRef = useRef(null);
  const mapChanged = prevMapIdRef.current !== crosswordMap?.id;
  if (mapChanged) {
    prevMapIdRef.current = crosswordMap?.id;
  }
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [activeCell, setActiveCell] = useState(null);
  const [answers, setAnswers] = useState(initialAnswers || {});
  const [input, setInput] = useState('');
  const [isCorrect, setIsCorrect] = useState(false);
  const [isWrong, setIsWrong] = useState(false);
  const [autoFill, setAutoFill] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [inputKey, setInputKey] = useState(0);
  const [webViewportHeight, setWebViewportHeight] = useState(null);
  const [answerCardHeight, setAnswerCardHeight] = useState(0);
  const [showClearModal, setShowClearModal] = useState(false);
  const [animatedCells, setAnimatedCells] = useState({});
  const [toast, setToast] = useState({ visible: false, message: '' });
  const hasShownClearRef = useRef(null);
  const toastAnim = useRef(new Animated.Value(0)).current;
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const uiScale = useUiScale();
  const sf = (n) => scaleFont(n, uiScale);
  const insets = useSafeAreaInsets();
  const inputRef = useRef(null);
  const boardAreaRef = useRef(null);
  const [boardAreaBottomY, setBoardAreaBottomY] = useState(0);
  const isPad = Platform.OS === 'ios' && Platform.isPad;
  const puzzleAreaRef = useRef(null);
  const [puzzleArea, setPuzzleArea] = useState({ y: 0, width: 0, height: 0 });
  const [keyboardFrame, setKeyboardFrame] = useState(null);
  const playAreaRef = useRef(null);
  const [playAreaTopY, setPlayAreaTopY] = useState(null);
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const translateYAnim = useRef(new Animated.Value(0)).current;
  const wrongTimerRef = useRef(null);
  const fadeTimerRef = useRef(null);
  // 실측·창 크기 중 하나가 오래된 값을 보고해도 좁은 쪽을 택해 세로 복귀 시 중앙 응집을 막는다
  const measuredWidth = puzzleArea.width > 0 ? puzzleArea.width : windowWidth;
  const measuredHeight = puzzleArea.height > 0 ? puzzleArea.height + insets.top : windowHeight;
  const padLayoutWidth = Math.min(measuredWidth, windowWidth || measuredWidth);
  const padLayoutHeight = Math.max(measuredHeight, windowHeight || measuredHeight);
  const padLayoutMinHeight = Math.min(measuredHeight, windowHeight || measuredHeight);
  const contentMaxWidth = useContentMaxWidth({ portrait: true });
  const contentSidePad = Math.max(0, ((padLayoutWidth || 0) - contentMaxWidth) / 2);
  const effectiveWidth = Math.min(padLayoutWidth || 0, contentMaxWidth);
  const puzzleTop = puzzleArea.height > 0 ? puzzleArea.y : insets.top;
  const puzzleBottom = puzzleArea.height > 0 ? puzzleArea.y + puzzleArea.height : windowHeight;
  const avoidPadKeyboard = isPad && keyboardFrame?.height > 0 &&
    Number.isFinite(keyboardFrame.screenY) && keyboardFrame.screenY < puzzleBottom &&
    keyboardFrame.screenY + keyboardFrame.height > puzzleTop;
  const keyboardBottom = avoidPadKeyboard ? keyboardFrame.screenY + keyboardFrame.height : puzzleBottom;

  const isPadLandscape = isPad && padLayoutWidth > padLayoutMinHeight;
  const landscapeContentWidth = Math.max(0, Math.min(padLayoutWidth - 48, 1120));
  const landscapeCardWidth = Math.min(420, Math.max(280, Math.round(landscapeContentWidth * 0.4)));
  const landscapeBodyTop = playAreaTopY ?? (puzzleTop + 160);
  const landscapeAreaBottom = puzzleBottom - insets.bottom - 16;
  const landscapeAboveEnd = avoidPadKeyboard ? Math.min(landscapeAreaBottom, keyboardFrame.screenY - 8) : landscapeAreaBottom;
  const landscapeBelowStart = avoidPadKeyboard ? Math.max(landscapeBodyTop, keyboardBottom + 8) : landscapeBodyTop;
  const landscapeUseBelow = avoidPadKeyboard &&
    Math.max(0, landscapeAreaBottom - landscapeBelowStart) > Math.max(0, landscapeAboveEnd - landscapeBodyTop);
  const landscapeBodyOffset = landscapeUseBelow ? landscapeBelowStart - landscapeBodyTop : 0;
  const landscapeBodyHeight = Math.max(0, landscapeUseBelow
    ? landscapeAreaBottom - landscapeBelowStart
    : landscapeAboveEnd - landscapeBodyTop);
  const landscapeCardMaxHeight = Math.max(0, landscapeBodyHeight - 32);

  const boardWidth = isPadLandscape
    ? Math.max(0, landscapeContentWidth - landscapeCardWidth - 24 - 4)
    : Math.max(200, effectiveWidth - 32);
  const availableHeight = isKeyboardVisible
    ? (Platform.OS === 'web' && webViewportHeight
      ? webViewportHeight
      : Math.max(200, (windowHeight || 0) - keyboardHeight))
    : (windowHeight || 0);
  const headerHeight = 160;
  const maxBoardHeight = isPadLandscape
    ? Math.max(0, landscapeBodyHeight - 32 - 4)
    : (padLayoutHeight || 0) - headerHeight;
  const cellSize = useMemo(() => (
    Number.isFinite(Math.floor(boardWidth / (crosswordMap.width || 1)))
      ? Math.max(8, Math.min(
        Math.floor(boardWidth / (crosswordMap.width || 1)),
        Math.floor(maxBoardHeight / (crosswordMap.height || 1)),
        Math.round((isPadLandscape ? 44 : 56) * uiScale)
      ))
      : 20
  ), [boardWidth, maxBoardHeight, crosswordMap.width, crosswordMap.height, uiScale, isPadLandscape]);

  // Reset map-specific state when crosswordMap changes (derived state pattern)
  if (mapChanged) {
    setAnswers(initialAnswers || {});
    setInput('');
    setIsCorrect(false);
    setIsWrong(false);
    setAutoFill(false);
    setSelectedSlot(null);
    setShowClearModal(false);
    setAnimatedCells({});
    hasShownClearRef.current = getFilledCellCount(crosswordMap, initialAnswers || {}) === getOpenCellCount(crosswordMap);
  }

  const exactBoardWidth = cellSize * (crosswordMap.width || 1) + 4;
  const boardHeight = cellSize * (crosswordMap.height || 1) + 4;

  const instanceIdRef = useRef(null);
  if (instanceIdRef.current === null) {
    instanceIdRef.current = Math.random().toString(36).slice(2, 8);
  }
  useEffect(() => {
    return () => {};
  }, []);

  useEffect(() => {
    onAnswersChange?.(crosswordMap.id, answers);
  }, [answers]);

  useEffect(() => {
    if (selectedSlot === null) return undefined;

    const focusTimer = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(focusTimer);
  }, [selectedSlot]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const input = inputRef.current;
    if (!input) return undefined;
    const onFocus = () => setIsKeyboardVisible(true);
    const onBlur = () => {
      const viewport = window.visualViewport;
      const baseHeight = baseHeightRef.current || window.innerHeight;
      const vh = viewport ? viewport.height : window.innerHeight;
      setIsKeyboardVisible(vh < baseHeight - 150);
    };
    input.addEventListener('focus', onFocus);
    input.addEventListener('blur', onBlur);
    return () => {
      input.removeEventListener('focus', onFocus);
      input.removeEventListener('blur', onBlur);
    };
  }, [selectedSlot]);

  const baseHeightRef = useRef(null);
  if (baseHeightRef.current === null && typeof window !== 'undefined') {
    baseHeightRef.current = window.innerHeight;
  }

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;

    const viewport = window.visualViewport;
    const baseHeight = baseHeightRef.current || window.innerHeight;

    const updateViewport = () => {
      const vh = viewport ? viewport.height : window.innerHeight;
      setWebViewportHeight(vh);
      setIsKeyboardVisible(vh < baseHeight - 150);
      window.scrollTo(0, 0);
    };

    updateViewport();
    if (viewport) {
      viewport.addEventListener('resize', updateViewport);
      viewport.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('resize', updateViewport);
    return () => {
      if (viewport) {
        viewport.removeEventListener('resize', updateViewport);
        viewport.removeEventListener('scroll', updateViewport);
      }
      window.removeEventListener('resize', updateViewport);
    };
  }, []);

  const measurePuzzleLayout = useCallback(() => {
    if (!isPad) return;
    puzzleAreaRef.current?.measureInWindow?.((_x, y, width, height) => {
      if (Number.isFinite(y) && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
        setPuzzleArea((previous) => previous.y === y && previous.width === width && previous.height === height ? previous : { y, width, height });
      }
    });
    playAreaRef.current?.measureInWindow?.((_x, y) => {
      if (Number.isFinite(y)) setPlayAreaTopY(y);
    });
    boardAreaRef.current?.measureInWindow?.((_x, y, _width, height) => {
      if (Number.isFinite(y) && Number.isFinite(height) && height > 0) {
        setBoardAreaBottomY(y + height);
      }
    });
  }, [isPad]);

  // 회전 시 onLayout/measure가 누락돼도 창 크기 변화 이벤트에서 재측정해 방향이 갱신되도록 한다
  useEffect(() => {
    if (!isPad) return undefined;
    const subscription = Dimensions.addEventListener('change', () => {
      measurePuzzleLayout();
      setTimeout(measurePuzzleLayout, 300);
    });
    return () => subscription.remove();
  }, [isPad, measurePuzzleLayout]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const frameEvent = Platform.OS === 'ios' ? 'keyboardDidChangeFrame' : 'keyboardDidChangeFrame';

    const updateFrame = (e) => {
      if (e.endCoordinates) {
        setKeyboardHeight(e.endCoordinates.height || 0);
        if (isPad) {
          setKeyboardFrame(e.endCoordinates);
          measurePuzzleLayout();
        }
      }
    };

    const subscriptions = [];

    subscriptions.push(Keyboard.addListener(showEvent, (e) => {
      setIsKeyboardVisible(true);
      setKeyboardHeight(e.endCoordinates?.height || 0);
      if (isPad) {
        setKeyboardFrame(e.endCoordinates || null);
        measurePuzzleLayout();
      }
    }));

    subscriptions.push(Keyboard.addListener(frameEvent, updateFrame));
    if (isPad) {
      subscriptions.push(Keyboard.addListener('keyboardWillChangeFrame', (e) => {
        if (e.endCoordinates) {
          setKeyboardFrame(e.endCoordinates);
          measurePuzzleLayout();
        }
      }));
    }

    subscriptions.push(Keyboard.addListener(hideEvent, () => {
      setIsKeyboardVisible(false);
      setKeyboardHeight(0);
      if (isPad) setKeyboardFrame(null);
    }));

    return () => {
      subscriptions.forEach((s) => s.remove());
    };
  }, [isPad, measurePuzzleLayout]);

  useEffect(() => () => {
    if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
  }, []);

  const triggerWrong = () => {
    setIsWrong(true);
    Animated.loop(
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 1, duration: 50, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -1, duration: 50, easing: Easing.linear, useNativeDriver: true }),
      ]),
      { iterations: 5 }
    ).start(() => shakeAnim.setValue(0));
  };

  const belowBoardSpace = Math.max(0, (windowHeight || 0) - boardAreaBottomY);
  const keyboardCardOffset = Math.max(0, keyboardHeight - belowBoardSpace);

  const slot = crosswordMap.cells[selectedSlot];
  const wordData = wordDataById[slot?.wordId];
  const isHinted = Boolean(hintedSlots?.[selectedSlot]) && !answers[selectedSlot];
  const clue = slot?.clue || wordData?.definition || '';
  const hintReferences = wordData?.references?.map(formatReferenceByChapter).join(', ') || '';

  const openCells = useMemo(() => {
    const cells = {};
    crosswordMap.grid.forEach((row, rowIndex) => {
      [...row].forEach((value, colIndex) => {
        if (value !== '#') cells[`${rowIndex}-${colIndex}`] = true;
      });
    });
    return cells;
  }, [crosswordMap]);

  const chooseSlot = (index) => {
    setSelectedSlot(index);
    setInputKey((current) => current + 1);
    setInput(answers[index] || '');
    setIsCorrect(Boolean(answers[index]));
    setIsWrong(false);

    if (inputRef.current) {
      inputRef.current.blur();
      inputRef.current.focus();
    }
  };

  const selectCell = (rowIndex, colIndex) => {
    const matchingSlots = crosswordMap.cells
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const end = item.direction === 'across' ? item.col + item.length : item.col;
        const bottom = item.direction === 'down' ? item.row + item.length : item.row;
        return (
          (item.direction === 'across' && rowIndex === item.row && colIndex >= item.col && colIndex < end) ||
          (item.direction === 'down' && colIndex === item.col && rowIndex >= item.row && rowIndex < bottom)
        );
      });

    if (!matchingSlots.length) return;
    const currentIndex = matchingSlots.findIndex(({ index }) => index === selectedSlot);
    const nextSlot = matchingSlots[currentIndex < 0 ? 0 : (currentIndex + 1) % matchingSlots.length];
    setActiveCell({ row: rowIndex, col: colIndex });
    chooseSlot(nextSlot.index);
  };

  const toggleDirection = () => {
    if (selectedSlot === null || !slot || !activeCell) return;
    const matchingSlots = crosswordMap.cells
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const end = item.direction === 'across' ? item.col + item.length : item.col;
        const bottom = item.direction === 'down' ? item.row + item.length : item.row;
        return (
          (item.direction === 'across' && activeCell.row === item.row && activeCell.col >= item.col && activeCell.col < end) ||
          (item.direction === 'down' && activeCell.col === item.col && activeCell.row >= item.row && activeCell.row < bottom)
        );
      });
    if (matchingSlots.length <= 1) return;
    const currentIndex = matchingSlots.findIndex(({ index }) => index === selectedSlot);
    const nextSlot = matchingSlots[(currentIndex + 1) % matchingSlots.length];
    chooseSlot(nextSlot.index);
  };

  const crossSlots = useMemo(() => {
    if (!slot || !activeCell) return [];
    return crosswordMap.cells
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const end = item.direction === 'across' ? item.col + item.length : item.col;
        const bottom = item.direction === 'down' ? item.row + item.length : item.row;
        return (
          (item.direction === 'across' && activeCell.row === item.row && activeCell.col >= item.col && activeCell.col < end) ||
          (item.direction === 'down' && activeCell.col === item.col && activeCell.row >= item.row && activeCell.row < bottom)
        );
      });
  }, [crosswordMap, slot, activeCell]);

  const toggleAutoFill = (enabled) => {
    setAutoFill(enabled);
  };

  const showToast = (message) => {
    setToast({ visible: true, message });
    Animated.timing(toastAnim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    setTimeout(() => {
      Animated.timing(toastAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => {
        setToast({ visible: false, message: '' });
      });
    }, 2000);
  };

  const submitAnswer = () => {
    if (!slot || !input) return;

    if (crosswordMap.title === 'E-1' && normalize(input) === '마스터') {
      onToggleMasterMode?.();
      const next = !masterMode;
      showToast(`마스터 모드 ${next ? '활성화' : '비활성화'}`);
      setInput('');
      setIsWrong(false);
      inputRef.current?.blur();
      Keyboard.dismiss();
      return;
    }

    if (normalize(input) === normalize(slot.answer)) {
      setAnswers((current) => ({ ...current, [selectedSlot]: slot.answer }));
      setInput(slot.answer);
      setIsCorrect(true);
      setIsWrong(false);
      inputRef.current?.blur();
      Keyboard.dismiss();
      setSelectedSlot(null);
      setInput('');
      setActiveCell(null);
      setSelectedSlot(null);
      setInput('');
      setActiveCell(null);

      const cellMap = {};
      for (let i = 0; i < slot.length; i++) {
        const r = slot.direction === 'across' ? slot.row : slot.row + i;
        const c = slot.direction === 'across' ? slot.col + i : slot.col;
        // 이미 다른 단어로 채워져 있는 셀은 제외
        const cellAlreadyFilled = Object.keys(answers).some((slotIdx) => {
          if (Number(slotIdx) === selectedSlot) return false;
          const otherSlot = crosswordMap.cells[Number(slotIdx)];
          if (!otherSlot) return false;
          const end = otherSlot.direction === 'across' ? otherSlot.col + otherSlot.length : otherSlot.col;
          const bottom = otherSlot.direction === 'down' ? otherSlot.row + otherSlot.length : otherSlot.row;
          return otherSlot.direction === 'across'
            ? (r === otherSlot.row && c >= otherSlot.col && c < end)
            : (c === otherSlot.col && r >= otherSlot.row && r < bottom);
        });
        if (cellAlreadyFilled) continue;
        cellMap[`${r}-${c}`] = { delay: 0 };
      }
      setAnimatedCells(cellMap);
      setTimeout(() => setAnimatedCells({}), 1000);
    } else {
      triggerWrong();
    }
  };


  const getCellText = (rowIndex, colIndex) => {
    const positions = crosswordMap.cells
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const end = item.direction === 'across' ? item.col + item.length : item.col;
        const bottom = item.direction === 'down' ? item.row + item.length : item.row;
        return (
          (item.direction === 'across' && rowIndex === item.row && colIndex >= item.col && colIndex < end) ||
          (item.direction === 'down' && colIndex === item.col && rowIndex >= item.row && rowIndex < bottom)
        );
      });

    for (const { item, index } of positions) {
      const solved = answers[index];
      if (!solved) {
        if (autoFill) {
          const offset = item.direction === 'across' ? colIndex - item.col : rowIndex - item.row;
          const letter = normalize(item.answer)[offset];
          if (letter) return { letter, preview: true };
        }
        continue;
      }
      const offset = item.direction === 'across' ? colIndex - item.col : rowIndex - item.row;
      const letter = normalize(solved)[offset];
      if (letter) return { letter, preview: false };
    }

    return { letter: '', preview: false };
  };

  const isSelectedCell = (rowIndex, colIndex) => {
    if (!slot) return false;
    const end = slot.direction === 'across' ? slot.col + slot.length : slot.col;
    const bottom = slot.direction === 'down' ? slot.row + slot.length : slot.row;
    return (
      (slot.direction === 'across' && rowIndex === slot.row && colIndex >= slot.col && colIndex < end) ||
      (slot.direction === 'down' && colIndex === slot.col && rowIndex >= slot.row && rowIndex < bottom)
    );
  };

  const filledCellCount = getFilledCellCount(crosswordMap, answers);
  const totalCellCount = Object.keys(openCells).length;
  const progress = totalCellCount ? Math.round((filledCellCount / totalCellCount) * 100) : 0;
  const hasActiveSlot = selectedSlot !== null && slot !== undefined;
  const activeStartY = (slot?.row || 0) * cellSize;
  const activeEndY = slot?.direction === 'down'
    ? activeStartY + (slot.length - 1) * cellSize
    : activeStartY;
  const activeCenterY = (activeStartY + activeEndY) / 2;
  const gridHeight = crosswordMap.grid.length * cellSize;
  const layerBelow = activeCenterY < gridHeight / 2;

  useEffect(() => {
    if (filledCellCount < totalCellCount) {
      hasShownClearRef.current = false;
      return;
    }

    if (totalCellCount > 0 && !hasShownClearRef.current) {
      hasShownClearRef.current = true;
      Keyboard.dismiss();
      const timer = setTimeout(() => setShowClearModal(true), 1500);
      return () => clearTimeout(timer);
    }
  }, [filledCellCount, totalCellCount]);

  return (
    <ImageBackground
      source={BG_IMAGE}
      resizeMode="cover"
      imageStyle={styles.bgFill}
      style={[styles.safeArea, { paddingTop: insets.top }]}
    >
      <StatusBar barStyle="dark-content" />
      <View ref={puzzleAreaRef} onLayout={isPad ? measurePuzzleLayout : undefined} style={[styles.container, { paddingHorizontal: isPadLandscape ? Math.max(16, (padLayoutWidth - landscapeContentWidth) / 2) : Math.round(16 + contentSidePad) }]}>
          {toast.visible && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.toastContainer,
                { opacity: toastAnim, transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }] },
              ]}
            >
              <Text style={[styles.toastText, { fontSize: sf(13) }]}>{toast.message}</Text>
            </Animated.View>
          )}
          <View style={styles.header}>
            <Pressable onPress={onBack} style={[styles.backButton, { paddingHorizontal: Math.round(10 * uiScale), paddingVertical: Math.round(6 * uiScale), borderRadius: Math.round(14 * uiScale) }]}>
              <Svg width={Math.round(16 * uiScale)} height={Math.round(16 * uiScale)} viewBox="0 0 24 24" fill="none" stroke="#7a6450" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M15 18l-6-6 6-6" />
              </Svg>
              <Text style={[styles.backButtonText, { fontSize: sf(12) }]}>맵 선택</Text>
            </Pressable>
            <Text style={[styles.mapTitle, { fontSize: sf(16) }]} numberOfLines={1}>{formatMapTitle(crosswordMap.title)}</Text>
            <View style={styles.headerBadges}>
              <View style={[styles.hintBadge, { paddingHorizontal: Math.round(12 * uiScale), paddingVertical: Math.round(8 * uiScale), borderRadius: Math.round(20 * uiScale) }]}>
                <Text style={[styles.hintBadgeText, { fontSize: sf(12) }]}>힌트 {hintPoints}</Text>
              </View>
              <View style={[styles.badge, { paddingHorizontal: Math.round(12 * uiScale), paddingVertical: Math.round(8 * uiScale), borderRadius: Math.round(20 * uiScale) }]}>
                <Text style={[styles.badgeText, { fontSize: sf(12) }]}>난이도 {averageDifficulty(crosswordMap).toFixed(1)}</Text>
              </View>
            </View>
          </View>

          {!isKeyboardVisible && (
            <View style={styles.statusRow}>
              <View style={styles.progressColumn}>
                <View style={styles.progressRow}>
                  <Text style={[styles.progressLabel, { fontSize: sf(13) }]}>퍼즐 진행도</Text>
                  <Text style={[styles.progressValue, { fontSize: sf(13) }]}>{filledCellCount}/{totalCellCount}</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${progress}%` }]} />
                </View>
              </View>
              {(masterMode || isMasterMode) && (
                <View style={styles.autoFillBox}>
                  <Text style={[styles.autoFillLabel, { fontSize: sf(12) }]}>정답 보기</Text>
                  <Switch
                    value={autoFill}
                    onValueChange={toggleAutoFill}
                    trackColor={{ false: '#e0d8c8', true: '#c8b898' }}
                    thumbColor={autoFill ? '#7a5c3a' : '#fdfbf6'}
                    accessibilityLabel="정답 자동 채우기"
                  />
                </View>
              )}
            </View>
          )}

          <Pressable
            ref={playAreaRef}
            onLayout={isPad ? measurePuzzleLayout : undefined}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-start' }}
            onPress={() => {
              if (selectedSlot !== null) {
                setSelectedSlot(null);
                setInput('');
                setIsCorrect(false);
                setIsWrong(false);
                inputRef.current?.blur();
              }
            }}
          >
          <View
            ref={boardAreaRef}
            onLayout={() => {
              if (isPad) { measurePuzzleLayout(); return; }
              boardAreaRef.current?.measureInWindow?.((x, y, w, h) => {
                if (typeof y === 'number' && typeof h === 'number') {
                  setBoardAreaBottomY(y + h);
                }
              });
            }}
            style={[
              styles.boardArea,
              {
                width: exactBoardWidth,
                height: boardHeight,
                justifyContent: 'flex-start',
                position: 'relative',
              },
              isPadLandscape && {
                width: landscapeContentWidth,
                height: landscapeBodyHeight,
                flexDirection: 'row',
                gap: 24,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: landscapeBodyOffset,
                marginBottom: 0,
              },
            ]}
          >
            <View style={[styles.boardClip, { width: exactBoardWidth, height: boardHeight, boxSizing: 'border-box' }]}>
              <View style={styles.board}>
                {crosswordMap.grid.map((row, rowIndex) => (
                  <View style={styles.gridRow} key={`row-${rowIndex}`}>
                    {[...row].map((value, colIndex) => {
                      const isOpen = openCells[`${rowIndex}-${colIndex}`];
                      const selected = isOpen && isSelectedCell(rowIndex, colIndex);
                      const isActive = selected && activeCell && activeCell.row === rowIndex && activeCell.col === colIndex;
                      return (
                        <Pressable
                          key={`${rowIndex}-${colIndex}`}
                          onPress={() => {
                            if (!isOpen) {
                              setSelectedSlot(null);
                              setInput('');
                              setIsCorrect(false);
                              setIsWrong(false);
                              setIsKeyboardVisible(false);
                              inputRef.current?.blur();
                              Keyboard.dismiss();
                              return;
                            }
                            selectCell(rowIndex, colIndex);
                          }}
                          style={[styles.cell, { width: cellSize, height: cellSize }, !isOpen && styles.blockedCell, selected && styles.selectedCell, isActive && styles.activeCell]}
                        >
                          {isOpen && (
                            (() => {
                              const { letter, preview } = getCellText(rowIndex, colIndex);
                              if (!letter) return null;
                              const cellFontSize = Math.max(12, Math.floor(cellSize * 0.55));
                              const cellKey = `${rowIndex}-${colIndex}`;
                              const animData = animatedCells[cellKey];
                              const shouldAnimate = !preview && Boolean(animData);
                              const animDelay = shouldAnimate ? animData.delay : 0;
                              return (
                                <>
                                {shouldAnimate && <CellBurst size={cellSize} />}
                                <HandwrittenText
                                  key={`${cellKey}-${letter}`}
                                  text={letter}
                                  fontSize={cellFontSize}
                                  color={preview ? '#c8bba8' : '#3a2e1f'}
                                  duration={400}
                                  stagger={0}
                                  strokeWidth={2}
                                  animate={shouldAnimate}
                                  delay={animDelay}
                                  style={styles.cellText}
                                />
                                </>
                              );
                            })()
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>

            {hasActiveSlot ? (
              <View
                style={[
                  styles.answerCardContainer,
                  isPadLandscape
                    ? { width: landscapeCardWidth, marginTop: 0, maxHeight: landscapeCardMaxHeight, flexShrink: 0, alignSelf: 'center' }
                    : {
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      [layerBelow ? 'bottom' : 'top']: 0,
                    },
                  !isPadLandscape && isKeyboardVisible && {
                    [layerBelow ? 'bottom' : 'top']: Platform.OS === 'web'
                      ? Math.max(0, (windowHeight || window.innerHeight) - (webViewportHeight || windowHeight || window.innerHeight))
                      : (layerBelow ? keyboardCardOffset : 0),
                  },
                ]}
                pointerEvents="auto"
                onLayout={(e) => setAnswerCardHeight(e.nativeEvent.layout.height)}
              >
                <AnswerCard
                  slot={slot}
                  selectedSlot={selectedSlot}
                  answers={answers}
                  input={input}
                  setInput={(text) => {
                    setInput(text);
                    setIsCorrect(false);
                    setIsWrong(false);
                  }}
                  inputKey={inputKey}
                  isCorrect={isCorrect}
                  isWrong={isWrong}
                  isHinted={isHinted}
                  clue={clue}
                  hintReferences={hintReferences}
                  hintPoints={hintPoints}
                  shakeAnim={shakeAnim}
                  fadeAnim={fadeAnim}
                  translateYAnim={translateYAnim}
                  onUseHint={(slotIndex) => onUseHint?.(crosswordMap.id, slotIndex)}
                  onSubmit={submitAnswer}
                  onClearInput={() => {
                    setAnswers((current) => {
                      const next = { ...current };
                      delete next[selectedSlot];
                      return next;
                    });
                    setInput('');
                    setIsCorrect(false);
                    setIsWrong(false);
                    inputRef.current?.focus();
                  }}
                  onFocusInput={() => {
                    if (Platform.OS !== 'web') setIsKeyboardVisible(true);
                    if (Platform.OS === 'web') {
                      const resetScroll = () => window.scrollTo(0, 0);
                      resetScroll();
                      setTimeout(resetScroll, 100);
                      setTimeout(resetScroll, 300);
                      setTimeout(resetScroll, 500);
                    }
                  }}
                  onBlurInput={() => {
                    if (Platform.OS !== 'web') setIsKeyboardVisible(false);
                  }}
                  inputRef={inputRef}
                  crossSlots={crossSlots}
                  onToggleDirection={toggleDirection}
                  scrollableClue={isPadLandscape}
                  maxHeight={isPadLandscape ? landscapeCardMaxHeight : undefined}
                />
              </View>
            ) : (
              <View style={[styles.emptySelectionContainer, isPadLandscape && { width: landscapeCardWidth, marginTop: 0, flexShrink: 0 }]} pointerEvents="none">
                <View style={styles.emptySelection}>
                  <Text style={[styles.emptySelectionTitle, { fontSize: sf(15) }]}>퍼즐판의 칸을 눌러 보세요</Text>
                  <Text style={[styles.emptySelectionText, { fontSize: sf(13) }]}>선택한 단어의 문제와 정답 입력칸이 이곳에 나타납니다.</Text>
                </View>
              </View>
            )}
          </View>
          </Pressable>
      </View>

      {showClearModal && (
      <Modal
        visible
        transparent
        animationType="fade"
        onRequestClose={() => setShowClearModal(false)}
      >
        <View style={styles.clearModalOverlay}>
          <View style={styles.clearModalCard}>
            <Pressable
              onPress={() => setShowClearModal(false)}
              accessibilityLabel="클리어 팝업 닫기"
              style={styles.clearModalCloseButton}
            >
              <Text style={styles.clearModalCloseText}>×</Text>
            </Pressable>
            <Text style={[styles.clearModalTitle, { fontSize: sf(22) }]}>퍼즐 클리어</Text>
            <Text style={[styles.clearModalText, { fontSize: sf(14) }]}>모든 글자를 채웠습니다.</Text>
            <Pressable
              onPress={() => {
                setShowClearModal(false);
                onBack();
              }}
              style={styles.clearModalButton}
            >
              <Text style={[styles.clearModalButtonText, { fontSize: sf(14) }]}>맵 선택으로 돌아가기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      )}
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  // 웹에서 ImageBackground가 에셋 고유 크기로만 그려지는 문제 방지 — 배경 이미지를 부모 크기로 채운다
  bgFill: { width: '100%', height: '100%' },

  flex: { flex: 1 },
  container: { flex: 1, padding: 16, position: 'relative' },
  answerCardContainer: {
    marginTop: 8,
    alignSelf: 'stretch',
  },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: '#f0ebe0', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1.5, borderColor: '#d8cdb8' },
  backButtonText: { color: '#7a6450', fontSize: 12, fontWeight: '800' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  mapTitle: { flex: 1, color: '#2e2418', fontSize: 16, fontWeight: '800', marginHorizontal: 10 },
  headerBadges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { backgroundColor: '#ece6d8', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  badgeText: { color: '#7a5c3a', fontSize: 12, fontWeight: '700' },
  hintBadge: { backgroundColor: '#fdf0e3', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  hintBadgeText: { color: '#e08a3c', fontSize: 12, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fdfbf6', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10, borderWidth: 1, borderColor: '#e0d8c8' },
  progressColumn: { flex: 1, paddingRight: 12 },
  autoFillBox: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  autoFillLabel: { color: '#8a7560', fontSize: 12, fontWeight: '700' },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  progressLabel: { color: '#8a7560', fontSize: 13, fontWeight: '600' },
  progressValue: { color: '#7a5c3a', fontSize: 13, fontWeight: '800' },
  progressTrack: { height: 8, backgroundColor: '#e8e0d0', borderRadius: 8, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#a8845a', borderRadius: 8 },
  boardArea: { alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  board: {
    backgroundColor: '#fdfbf6',
  },
  boardClip: {
    overflow: 'hidden',
    height: '100%',
    borderWidth: 2,
    borderColor: '#7a5c3a',
    borderRadius: 8,
    shadowColor: '#3a2e1f',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  gridRow: { flexDirection: 'row' },
  cell: { width: 36, height: 36, borderWidth: 0.5, borderColor: '#d8cdb8', backgroundColor: '#fdfbf6', alignItems: 'center', justifyContent: 'center' },
  blockedCell: { backgroundColor: '#3a2e1f', borderColor: '#3a2e1f' },
  selectedCell: { backgroundColor: '#f0e8d8', borderColor: '#a8845a', borderWidth: 2 },
  activeCell: { backgroundColor: '#e8d5b8', borderColor: '#7a5c3a', borderWidth: 2.5 },
  cellText: {},
  emptySelectionContainer: { width: '100%', marginTop: 8 },
  emptySelection: { backgroundColor: '#fdfbf6', borderRadius: 16, padding: 20, alignItems: 'center', borderWidth: 1, borderColor: '#e0d8c8' },
  emptySelectionTitle: { color: '#7a6450', fontSize: 15, fontWeight: '700', marginBottom: 6 },
  emptySelectionText: { color: '#a89880', fontSize: 13, textAlign: 'center' },
  clue: { color: '#34485d', fontSize: 13, lineHeight: 19 },
  check: { color: '#3c9a72', fontSize: 11, fontWeight: '800', marginLeft: 8 },
  clearModalOverlay: { flex: 1, backgroundColor: 'rgba(23, 37, 54, 0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  clearModalCard: { width: '100%', maxWidth: 360, backgroundColor: '#fdfbf6', borderRadius: 20, padding: 24, alignItems: 'center' },
  clearModalCloseButton: { position: 'absolute', top: 8, right: 8, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  clearModalCloseText: { color: '#8b98a5', fontSize: 24, lineHeight: 26, fontWeight: '500' },
  clearModalTitle: { color: '#7a5c3a', fontSize: 22, fontWeight: '800' },
  clearModalText: { color: '#8a7560', fontSize: 14, marginTop: 8, marginBottom: 20 },
  clearModalButton: { backgroundColor: '#7a5c3a', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12 },
  clearModalButtonText: { color: '#fdfbf6', fontSize: 14, fontWeight: '800' },
  toastContainer: { position: 'absolute', top: 60, left: 20, right: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(46, 36, 24, 0.85)', borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10, zIndex: 100, shadowColor: '#2e2418', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 8 },
  toastText: { color: '#fdfbf6', fontSize: 13, fontWeight: '700' },
});

export default PuzzleScreen;
