import { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import Button from '@/components/ui/Button';
import ErrorBox from '@/components/ui/ErrorBox';
import Input from '@/components/ui/Input';
import { deleteLocalPhoto } from '@/features/audit/api';
import type { Asset } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { requestDisposal } from './api';
import { validateDisposalRequest } from './disposal';

// Port of the "Request Asset Disposal" modal in PWA features/assets/AssetMasterList.jsx.
// Headmaster only. The comment and the photo are both required.
export default function DisposalRequestModal({
  asset,
  schoolId,
  userId,
  onClose,
  onSubmitted,
}: {
  asset: Asset;
  schoolId: string;
  userId: string;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [remarks, setRemarks] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const close = () => {
    if (submitting) return;
    deleteLocalPhoto(photoUri);
    onClose();
  };

  const pick = async (source: 'camera' | 'library') => {
    try {
      const perm =
        source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setError(source === 'camera' ? 'Allow camera access to take a photo.' : 'Allow photo access to choose an image.');
        return;
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const picked = result.canceled ? null : result.assets?.[0];
      if (!picked) return;
      deleteLocalPhoto(photoUri);
      setPhotoUri(picked.uri);
      setError(null);
    } catch (e) {
      setError('Could not open the photo: ' + (e as Error).message);
    }
  };

  const choosePhoto = () =>
    Alert.alert('Evidence Photo', undefined, [
      { text: 'Take Photo', onPress: () => pick('camera') },
      { text: 'Choose from Library', onPress: () => pick('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const submit = async () => {
    const problem = validateDisposalRequest(remarks, !!photoUri);
    if (problem || !photoUri) {
      setError(problem);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await requestDisposal({ asset, schoolId, userId, remarks, photoUri });
      deleteLocalPhoto(photoUri);
      onSubmitted();
    } catch (e) {
      setError((e as Error).message || 'Failed to send the disposal request.');
      setSubmitting(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Request Asset Disposal</Text>
            <Pressable onPress={close} disabled={submitting} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.slate400} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.details}>
              <Text style={styles.assetName}>{asset.asset_name}</Text>
              <Text style={styles.assetId}>{asset.qr_code_id || asset.asset_id}</Text>
            </View>

            <Input
              label="Justification Comment (Required)"
              multiline
              numberOfLines={3}
              value={remarks}
              onChangeText={setRemarks}
              editable={!submitting}
              placeholder="e.g. Rosak teruk akibat banjir dan kos pembaikan melebihi nilai semasa"
            />

            <View style={{ gap: 6 }}>
              <Text style={styles.label}>EVIDENCE PHOTO (REQUIRED)</Text>
              {photoUri ? <Image source={{ uri: photoUri }} style={styles.photo} accessibilityLabel="Disposal evidence preview" /> : null}
              <Button
                title={photoUri ? 'Change Photo' : 'Take Photo or Upload'}
                icon="camera-outline"
                variant="secondary"
                compact
                disabled={submitting}
                onPress={choosePhoto}
              />
            </View>

            {error ? <ErrorBox message={error} /> : null}

            <View style={styles.actions}>
              <Button title="Cancel" variant="secondary" compact disabled={submitting} onPress={close} style={{ flex: 1 }} />
              <Button title={submitting ? 'Sending...' : 'Submit to Ministry'} compact loading={submitting} onPress={submit} style={{ flex: 1 }} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden', maxHeight: '90%' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: 18,
    paddingRight: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate200,
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: colors.slate800 },
  closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 18, gap: 14 },
  details: { backgroundColor: colors.slate50, borderRadius: radius.lg, padding: 12, gap: 3 },
  assetName: { fontSize: 14, fontWeight: '700', color: colors.slate800 },
  assetId: { fontSize: 12, color: colors.slate500 },
  label: { fontSize: 12, fontWeight: '700', color: colors.slate600, letterSpacing: 0.8 },
  photo: { width: '100%', height: 160, borderRadius: radius.lg, backgroundColor: colors.slate100 },
  actions: { flexDirection: 'row', gap: 10 },
});
