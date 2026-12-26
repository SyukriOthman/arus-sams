import { useState } from 'react';
import { ActionSheetIOS, Alert, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import ErrorBox from '@/components/ui/ErrorBox';
import { SectionLabel } from '@/components/ui/Screen';
import type { AssetCondition, UsageStatus } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { formatDateTimeShort } from '@/lib/format';
import { CONDITIONS, USAGE_OPTIONS } from './constants';
import { deleteLocalPhoto, type PhotoAttachment } from './api';

export type AuditFormValues = {
  usageStatus: UsageStatus;
  condition: AssetCondition;
  remarks: string;
  followUp: string;
  photo: PhotoAttachment | null;
};

// "Audit Form" card from PWA MobileAudit.jsx.
export default function AuditForm({
  inspectorName,
  submitting,
  submitError,
  onSubmit,
}: {
  inspectorName: string;
  submitting: boolean;
  submitError: string | null;
  onSubmit: (values: AuditFormValues) => void;
}) {
  const [usageStatus, setUsageStatus] = useState<UsageStatus | null>(null);
  const [condition, setCondition] = useState<AssetCondition | null>(null);
  const [remarks, setRemarks] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [photo, setPhoto] = useState<PhotoAttachment | null>(null);

  const canSubmit = !!usageStatus && !!condition && !submitting;

  const pick = async (source: 'camera' | 'library') => {
    const perm =
      source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', source === 'camera' ? 'Allow camera access to take a photo.' : 'Allow photo access to choose an image.');
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
    const result = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (result.canceled || !result.assets?.[0]) return;
    const a = result.assets[0];
    if (photo) deleteLocalPhoto(photo.uri);
    setPhoto({ uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg' });
  };

  // PWA: <input type="file" accept="image/*" capture="environment"> offered both options.
  const choosePhoto = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Take Photo', 'Choose from Library', 'Cancel'], cancelButtonIndex: 2 },
        (i) => (i === 0 ? pick('camera') : i === 1 ? pick('library') : undefined),
      );
    } else {
      Alert.alert('Photo Evidence', undefined, [
        { text: 'Take Photo', onPress: () => pick('camera') },
        { text: 'Choose from Library', onPress: () => pick('library') },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  const removePhoto = () => {
    if (photo) deleteLocalPhoto(photo.uri);
    setPhoto(null);
  };

  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>Audit Form</Text>
        <Text style={styles.subtitle}>Record the current condition of this asset</Text>
      </View>

      <View style={styles.body}>
        <View>
          <SectionLabel text="Usage Status" required />
          <View style={styles.usageRow}>
            {USAGE_OPTIONS.map((opt) => {
              const selected = usageStatus === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setUsageStatus(opt.value)}
                  style={[styles.option, styles.usageOption, selected && styles.optionSelectedTeal]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                >
                  <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.inline}>
                      <View style={[styles.smallDot, { backgroundColor: opt.dot }]} />
                      <Text style={styles.optionLabel}>{opt.label}</Text>
                    </View>
                    <Text style={styles.optionDesc}>{opt.desc}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View>
          <SectionLabel text="Physical Condition" required />
          <View style={{ gap: 8 }}>
            {CONDITIONS.map((opt) => {
              const selected = condition === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setCondition(opt.value)}
                  style={[styles.option, selected && { borderColor: opt.border, backgroundColor: opt.bg }]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                >
                  <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
                  <View style={[styles.condDot, { backgroundColor: opt.dot }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionLabel}>{opt.label}</Text>
                    <Text style={styles.optionDesc}>{opt.desc}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View>
          <SectionLabel text="Remarks" />
          <Input multiline numberOfLines={2} value={remarks} onChangeText={setRemarks} placeholder="Any observations or notes…" />
        </View>

        <View>
          <SectionLabel text="Photo Evidence" />
          {photo ? (
            <View style={[styles.photoBox, styles.photoBoxFilled]}>
              <Image source={{ uri: photo.uri }} style={styles.photo} />
              <View>
                <Text style={styles.photoAttached}>Photo attached</Text>
                <Pressable onPress={removePhoto} hitSlop={8}>
                  <Text style={styles.photoRemove}>Remove</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable onPress={choosePhoto} style={styles.photoBox} accessibilityRole="button">
              <Ionicons name="camera-outline" size={18} color={colors.slate500} />
              <Text style={styles.photoPrompt}>Take Photo or Upload</Text>
            </Pressable>
          )}
        </View>

        <View>
          <SectionLabel text="Follow-up Action" />
          <Input value={followUp} onChangeText={setFollowUp} placeholder="e.g. Schedule maintenance, report to office…" />
        </View>

        <View style={styles.inspector}>
          <View style={styles.inspectorAvatar}>
            <Text style={styles.inspectorLetter}>{(inspectorName || 'U').charAt(0).toUpperCase()}</Text>
          </View>
          <View>
            <Text style={styles.inspectorName}>{inspectorName || 'Unknown'}</Text>
            <Text style={styles.inspectorTime}>{formatDateTimeShort()}</Text>
          </View>
        </View>

        {submitError ? <ErrorBox message={submitError} /> : null}

        <Button
          title={submitting ? 'Submitting…' : '✓ Submit Audit Record'}
          loading={submitting}
          disabled={!canSubmit}
          onPress={() =>
            usageStatus && condition && onSubmit({ usageStatus, condition, remarks, followUp, photo })
          }
        />
        {!usageStatus || !condition ? (
          <Text style={styles.submitHint}>Select usage status and condition to enable submit</Text>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  title: { fontSize: 16, fontWeight: '700', color: colors.slate800 },
  subtitle: { fontSize: 12, color: colors.slate400, marginTop: 2 },
  body: { padding: 16, gap: 20 },
  usageRow: { flexDirection: 'row', gap: 10 },
  usageOption: { flex: 1 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    minHeight: 56,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.slate200,
    backgroundColor: colors.white,
  },
  optionSelectedTeal: { borderColor: colors.teal500, backgroundColor: colors.teal50 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.slate300, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.teal600 },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.teal600 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  smallDot: { width: 8, height: 8, borderRadius: 4 },
  condDot: { width: 10, height: 10, borderRadius: 5 },
  optionLabel: { fontSize: 14, fontWeight: '700', color: colors.slate800 },
  optionDesc: { fontSize: 12, color: colors.slate400 },
  photoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.slate200,
    borderRadius: radius.lg,
    padding: 16,
    minHeight: 56,
  },
  photoBoxFilled: { justifyContent: 'flex-start', borderColor: colors.teal300, backgroundColor: colors.teal50, gap: 12 },
  photo: { width: 56, height: 56, borderRadius: radius.md, borderWidth: 1, borderColor: colors.slate200 },
  photoAttached: { fontSize: 13, fontWeight: '700', color: colors.teal700 },
  photoRemove: { fontSize: 13, color: colors.red500, marginTop: 4 },
  photoPrompt: { fontSize: 14, color: colors.slate500 },
  inspector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: colors.slate50,
    borderWidth: 1,
    borderColor: colors.slate200,
    borderRadius: radius.lg,
  },
  inspectorAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.teal600, alignItems: 'center', justifyContent: 'center' },
  inspectorLetter: { color: colors.white, fontWeight: '700' },
  inspectorName: { fontSize: 13, fontWeight: '700', color: colors.slate700 },
  inspectorTime: { fontSize: 12, color: colors.slate400 },
  submitHint: { fontSize: 12, color: colors.slate400, textAlign: 'center', marginTop: -10 },
});
