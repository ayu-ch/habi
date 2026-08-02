// ─────────────────────────────────────────────────────────────
// BottomSheet — the slide-up modal used by every editing surface.
// Slides up on mount, drags down to dismiss (from the header), fades
// a backdrop, and plays an exit animation before unmounting.
// ─────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import { Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { C, EASE } from '../theme';

const IN = { duration: 320, easing: EASE };
const OUT = { duration: 240, easing: EASE };

export function BottomSheet({
  onClose,
  header,
  children,
  bodyStyle,
  height,
}: {
  onClose: () => void;
  header: React.ReactNode;
  children: React.ReactNode;
  bodyStyle?: StyleProp<ViewStyle>;
  /** Sheet travel distance; defaults to a generous value. */
  height: number;
}) {
  const insets = useSafeAreaInsets();
  const ty = useSharedValue(height);
  const backdrop = useSharedValue(0);

  useEffect(() => {
    ty.value = withTiming(0, IN);
    backdrop.value = withTiming(1, IN);
  }, [ty, backdrop]);

  const close = () => {
    backdrop.value = withTiming(0, OUT);
    ty.value = withTiming(height, OUT, (finished) => {
      if (finished) runOnJS(onClose)();
    });
  };

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      ty.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 900) {
        backdrop.value = withTiming(0, OUT);
        ty.value = withTiming(height, OUT, (finished) => {
          if (finished) runOnJS(onClose)();
        });
      } else {
        ty.value = withTiming(0, IN);
      }
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 75 }}>
      <AnimatedPressable
        style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(11,10,10,0.75)' }, backdropStyle]}
        onPress={close}
      />
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            maxHeight: '88%',
            backgroundColor: C.ink,
            borderTopWidth: 3,
            borderTopColor: C.white,
          },
          sheetStyle,
        ]}
      >
        <GestureDetector gesture={pan}>
          <View>{header}</View>
        </GestureDetector>
        <Animated.ScrollView
          style={bodyStyle}
          contentContainerStyle={{ padding: 16, paddingBottom: 28 + insets.bottom }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          {children}
        </Animated.ScrollView>
      </Animated.View>
    </View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
