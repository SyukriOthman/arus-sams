import { Alert } from 'react-native';

/** The Protect-in-Place popup. True for "Move Anyway". */
export function askProtectInPlace(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      'Protect in Place',
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Move Anyway', style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: false },
    );
  });
}
