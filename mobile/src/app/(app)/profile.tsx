import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/features/auth/AuthProvider';
import { changePassword, fetchProfile, getPasswordStrength, uploadAvatar, type ProfileData } from '@/features/profile/api';
import { LoadingText, Screen } from '@/components/ui/Screen';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import ErrorBox from '@/components/ui/ErrorBox';
import { colors, radius } from '@/theme/colors';
import { roleLabel } from '@/lib/format';
import { MONO } from '@/theme/typography';

function PasswordField({
  label,
  value,
  onChange,
  placeholder,
  invalid,
  valid,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  invalid?: boolean;
  valid?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <View>
      <Input
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        invalid={invalid}
        valid={valid}
        style={{ paddingRight: 64 }}
      />
      <Pressable onPress={() => setShow((s) => !s)} style={styles.showBtn} accessibilityLabel={show ? 'Hide password' : 'Show password'}>
        <Text style={styles.showText}>{show ? 'HIDE' : 'SHOW'}</Text>
      </Pressable>
    </View>
  );
}

// Port of PWA features/auth/UserProfile.jsx.
export default function ProfileScreen() {
  const { staff, updateStaff } = useAuth();
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const [showPw, setShowPw] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);

  const load = useCallback(async () => {
    if (!staff?.id) return;
    try {
      setLoadError(null);
      setData(await fetchProfile(staff.id));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [staff?.id]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const handleChangePicture = async () => {
    setAvatarError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setAvatarError('Allow photo access to choose a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (result.canceled || !result.assets?.[0] || !data) return;
    setUploading(true);
    try {
      const a = result.assets[0];
      const url = await uploadAvatar(data.profile, { uri: a.uri, mimeType: a.mimeType, fileSize: a.fileSize });
      setData({ ...data, profile: { ...data.profile, profile_pic: url } });
      updateStaff({ profile_pic: url });
    } catch (e) {
      setAvatarError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const cancelPassword = () => {
    setShowPw(false);
    setNewPassword('');
    setConfirmPassword('');
    setPwError(null);
    setPwSuccess(false);
  };

  const handleChangePassword = async () => {
    setPwError(null);
    if (newPassword.length < 6) return setPwError('New password must be at least 6 characters.');
    if (newPassword !== confirmPassword) return setPwError('New passwords do not match.');
    setPwLoading(true);
    try {
      await changePassword(newPassword);
      setPwSuccess(true);
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(cancelPassword, 2500);
    } catch (e) {
      setPwError((e as Error).message);
    } finally {
      setPwLoading(false);
    }
  };

  if (loading) return <LoadingText text="Loading your profile..." />;
  if (!data)
    return (
      <Screen>
        <ErrorBox message={loadError ?? 'Could not load profile data.'} />
      </Screen>
    );

  const { profile, schoolName, schoolCode } = data;
  const strength = getPasswordStrength(newPassword);
  const match = confirmPassword.length > 0 && newPassword === confirmPassword;
  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const roleColors =
    profile.role === 'headmaster'
      ? { bg: colors.amber100, text: colors.amber700 }
      : profile.role === 'superadmin'
        ? { bg: colors.purple100, text: colors.purple700 }
        : { bg: colors.teal100, text: colors.teal700 };

  const fields = [
    { label: 'Email Address', value: profile.email },
    { label: 'Phone Number', value: profile.phone_no || '—' },
    { label: 'IC Number', value: profile.ic_number || '—', mono: true },
    {
      label: 'Assigned Institution',
      value: profile.school_id ? `${schoolName || 'Loading...'} (${schoolCode || '...'})` : 'Ministry Level (Superadmin)',
    },
  ];

  return (
    <Screen>
      <Card style={{ padding: 16 }}>
        <View style={styles.headerRow}>
          <Text style={styles.pageTitle}>My Personal Profile</Text>
          <Button title={uploading ? 'Uploading...' : 'Change Picture'} icon="camera-outline" variant="secondary" compact loading={uploading} onPress={handleChangePicture} />
        </View>

        <View style={styles.identity}>
          {profile.profile_pic ? (
            <Image source={{ uri: profile.profile_pic }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarLetter}>{profile.full_name.charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{profile.full_name}</Text>
            <View style={[styles.rolePill, { backgroundColor: roleColors.bg }]}>
              <Text style={[styles.roleText, { color: roleColors.text }]}>{roleLabel(profile.role)}</Text>
            </View>
          </View>
        </View>

        {avatarError ? <ErrorBox message={avatarError} /> : null}

        <View style={{ gap: 10, marginTop: 12 }}>
          {fields.map((f) => (
            <View key={f.label} style={styles.field}>
              <Text style={styles.fieldLabel}>{f.label.toUpperCase()}</Text>
              <Text style={[styles.fieldValue, f.mono && { fontFamily: MONO }]} numberOfLines={2}>
                {f.value}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <Pressable
          onPress={() => (showPw ? cancelPassword() : setShowPw(true))}
          style={styles.pwToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: showPw }}
        >
          <View style={styles.pwIcon}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.slate600} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.pwTitle}>Change Password</Text>
            <Text style={styles.pwSub}>Update your account access password</Text>
          </View>
          <Ionicons name={showPw ? 'chevron-up' : 'chevron-down'} size={18} color={colors.slate400} />
        </Pressable>

        {showPw ? (
          <View style={styles.pwBody}>
            {pwSuccess ? (
              <View style={{ alignItems: 'center', gap: 8, paddingVertical: 20 }}>
                <View style={styles.pwSuccessIcon}>
                  <Ionicons name="checkmark" size={32} color={colors.green600} />
                </View>
                <Text style={styles.pwSuccessTitle}>Password Updated!</Text>
                <Text style={styles.pwSub}>Your new password is now active.</Text>
              </View>
            ) : (
              <View style={{ gap: 16 }}>
                {pwError ? <ErrorBox message={pwError} /> : null}
                <View>
                  <PasswordField label="New Password" value={newPassword} onChange={setNewPassword} placeholder="Enter new password" />
                  {strength ? (
                    <View style={{ marginTop: 8, gap: 4 }}>
                      <View style={styles.meter}>
                        <View style={{ width: strength.width, backgroundColor: strength.color, height: '100%', borderRadius: 3 }} />
                      </View>
                      <Text style={[styles.strength, { color: strength.color }]}>Strength: {strength.label}</Text>
                    </View>
                  ) : null}
                </View>
                <View>
                  <PasswordField
                    label="Confirm New Password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    placeholder="Re-enter new password"
                    invalid={mismatch}
                    valid={match}
                  />
                  {match ? <Text style={[styles.matchText, { color: colors.green600 }]}>✓ Passwords match</Text> : null}
                  {mismatch ? <Text style={[styles.matchText, { color: colors.red500 }]}>✕ Passwords do not match</Text> : null}
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Button title="Cancel" variant="outline" onPress={cancelPassword} style={{ flex: 1 }} compact />
                  <Button
                    title={pwLoading ? 'Updating...' : 'Update Password'}
                    icon="lock-closed-outline"
                    onPress={handleChangePassword}
                    loading={pwLoading}
                    disabled={!match}
                    style={{ flex: 2 }}
                    compact
                  />
                </View>
              </View>
            )}
          </View>
        ) : null}
      </Card>

    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  pageTitle: { fontSize: 18, fontWeight: '800', color: colors.slate800, flexShrink: 1 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 16, marginBottom: 8 },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 4, borderColor: colors.slate100 },
  avatarFallback: { backgroundColor: colors.teal100, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { fontSize: 30, fontWeight: '800', color: colors.teal600 },
  name: { fontSize: 20, fontWeight: '800', color: colors.slate800 },
  rolePill: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 4, marginTop: 6 },
  roleText: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  field: { backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate100, borderRadius: radius.md, padding: 12 },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: colors.slate400, letterSpacing: 0.5, marginBottom: 4 },
  fieldValue: { fontSize: 14, fontWeight: '500', color: colors.slate800 },
  pwToggle: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 64 },
  pwIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.slate100, alignItems: 'center', justifyContent: 'center' },
  pwTitle: { fontSize: 15, fontWeight: '700', color: colors.slate800 },
  pwSub: { fontSize: 12, color: colors.slate400, marginTop: 2 },
  pwBody: { paddingHorizontal: 16, paddingBottom: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.slate100 },
  pwSuccessIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.green100, alignItems: 'center', justifyContent: 'center' },
  pwSuccessTitle: { fontSize: 17, fontWeight: '700', color: colors.green700 },
  meter: { height: 6, backgroundColor: colors.slate100, borderRadius: 3, overflow: 'hidden' },
  strength: { fontSize: 12, fontWeight: '600' },
  matchText: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  showBtn: { position: 'absolute', right: 0, bottom: 0, height: 48, paddingHorizontal: 14, justifyContent: 'center' },
  showText: { fontSize: 12, fontWeight: '700', color: colors.slate400 },
});
