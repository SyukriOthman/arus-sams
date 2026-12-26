import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/features/auth/AuthProvider';
import { fetchSchool } from '@/features/school/api';
import FloodDashboard from '@/features/telemetry/FloodDashboard';
import { LoadingText, Screen } from '@/components/ui/Screen';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import ErrorBox from '@/components/ui/ErrorBox';
import type { School } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { MONO } from '@/theme/typography';

function InfoRow({ icon, label, children }: { icon: keyof typeof Ionicons.glyphMap; label: string; children: React.ReactNode }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={20} color={colors.slate400} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label.toUpperCase()}</Text>
        {children}
      </View>
    </View>
  );
}

const NotSpecified = () => <Text style={styles.notSpecified}>Not specified</Text>;

// Port of PWA components/SchoolProfile.jsx (read view) + the flood dashboard below it
// (telemetry cards and, during an evacuation, the Live Evacuation Task Board).
// The edit form is not ported: school details are maintained on the web dashboard.
export default function SchoolScreen() {
  const { schoolId, role, staff } = useAuth();
  const [school, setSchool] = useState<School | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!schoolId) return;
    try {
      setError(null);
      setSchool(await fetchSchool(schoolId));
    } catch (e) {
      setError('Could not load school profile: ' + (e as Error).message);
    }
  }, [schoolId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshKey((k) => k + 1);
    setRefreshing(false);
  };

  if (loading) return <LoadingText text="Loading profile data..." />;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <Card style={{ padding: 16 }}>
        <Text style={styles.pageTitle}>School Profile</Text>
        <Text style={styles.pageSubtitle}>Institutional identity, geographic coordinates, and contact information.</Text>
      </Card>

      {error ? <ErrorBox message={error} /> : null}

      <Card style={styles.identity}>
        <View style={styles.identityIcon}>
          <Ionicons name="business-outline" size={40} color={colors.teal600} />
        </View>
        <Text style={styles.schoolName}>{school?.school_name || 'School Name'}</Text>
        <Text style={styles.schoolCode}>{school?.school_code || 'Code Pending'}</Text>
        <View style={styles.badges}>
          <Badge label={school?.state || 'No State'} variant="brand" />
          {school?.ptj_code ? <Badge label={`PTJ: ${school.ptj_code}`} variant="neutral" /> : null}
        </View>
      </Card>

      <Card>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>School Information</Text>
        </View>
        <View style={{ padding: 16, gap: 20 }}>
          <InfoRow icon="location-outline" label="Official Address">
            {school?.address_line ? (
              <>
                <Text style={styles.addressLine}>{school.address_line}</Text>
                <Text style={styles.addressSub}>
                  {school.postcode} {school.city}, {school.state}
                </Text>
              </>
            ) : (
              <NotSpecified />
            )}
          </InfoRow>
          <InfoRow icon="globe-outline" label="Geographic Coordinates">
            {school?.latitude != null && school?.longitude != null ? (
              <Text style={styles.coords}>
                {school.latitude}, {school.longitude}
              </Text>
            ) : (
              <NotSpecified />
            )}
          </InfoRow>
          <InfoRow icon="call-outline" label="Contact Number">
            {school?.contact_no ? <Text style={styles.addressLine}>{school.contact_no}</Text> : <NotSpecified />}
          </InfoRow>
        </View>
      </Card>

      {schoolId ? (
        <View style={{ marginTop: 8 }}>
          <FloodDashboard schoolId={schoolId} role={role} staffName={staff?.full_name} refreshKey={refreshKey} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageTitle: { fontSize: 20, fontWeight: '800', color: colors.slate800 },
  pageSubtitle: { fontSize: 14, color: colors.slate500, marginTop: 4 },
  identity: { padding: 24, alignItems: 'center' },
  identityIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.teal50, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  schoolName: { fontSize: 22, fontWeight: '800', color: colors.slate900, textAlign: 'center', marginBottom: 6 },
  schoolCode: { fontSize: 15, fontWeight: '500', color: colors.slate500, marginBottom: 14 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  cardHead: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.slate800 },
  infoRow: { flexDirection: 'row', gap: 14 },
  infoIcon: { padding: 8, backgroundColor: colors.slate50, borderRadius: radius.md, alignSelf: 'flex-start' },
  infoLabel: { fontSize: 12, fontWeight: '700', color: colors.slate400, letterSpacing: 0.5, marginBottom: 4 },
  addressLine: { fontSize: 16, fontWeight: '500', color: colors.slate800 },
  addressSub: { fontSize: 14, color: colors.slate600 },
  coords: { fontFamily: MONO, fontSize: 14, color: colors.slate800 },
  notSpecified: { fontStyle: 'italic', color: colors.slate400 },
});
