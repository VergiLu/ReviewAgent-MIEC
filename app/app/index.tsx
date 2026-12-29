import { useQuery } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { API_BASE_URL } from '@/config/env';
import { fetchApiHealth } from '@/lib/health';

export default function HomeScreen() {
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: fetchApiHealth,
  });

  const healthData = healthQuery.data?.payload.data ?? null;
  const healthMeta = healthQuery.data?.payload.meta ?? null;
  const errorMessage =
    healthQuery.error instanceof Error ? healthQuery.error.message : 'Unable to reach API server';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Finals Week Review Planner</Text>
        <Text style={styles.subtitle}>Sprint 0.2 Expo Router Walking Skeleton</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Backend Health Check</Text>
        <Text style={styles.metaText}>Endpoint: {API_BASE_URL}/health</Text>

        {healthQuery.isPending ? (
          <Text style={styles.statusPending}>Checking backend connectivity...</Text>
        ) : healthQuery.isError ? (
          <View style={styles.statusBlock}>
            <Text style={styles.statusError}>Connection Failed</Text>
            <Text style={styles.detailText}>{errorMessage}</Text>
          </View>
        ) : (
          <View style={styles.statusBlock}>
            <Text
              style={healthData?.status === 'ok' ? styles.statusSuccess : styles.statusDegraded}
            >
              Status: {healthData?.status ?? 'unknown'} (HTTP {healthQuery.data.httpStatus})
            </Text>
            <Text style={styles.detailText}>Database: {healthData?.db ?? 'unknown'}</Text>
            <Text style={styles.detailText}>
              Demo Mode: {healthMeta?.demoMode ? 'Enabled' : 'Disabled'}
            </Text>
            <Text style={styles.detailText}>Request ID: {healthMeta?.requestId ?? 'n/a'}</Text>
            <Text style={styles.detailText}>Timestamp: {healthMeta?.timestamp ?? 'n/a'}</Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={healthQuery.isFetching}
          onPress={() => {
            void healthQuery.refetch();
          }}
          style={({ pressed }) => [
            styles.retryButton,
            healthQuery.isFetching ? styles.buttonDisabled : null,
            pressed ? styles.buttonPressed : null,
          ]}
        >
          <Text style={styles.retryButtonText}>
            {healthQuery.isFetching ? 'Checking...' : 'Retry Health Check'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Route Navigation</Text>
        <Text style={styles.detailText}>
          Verify navigation across authentication and main tab shells.
        </Text>

        <Link href="/(auth)/login" asChild>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.navButton, pressed ? styles.buttonPressed : null]}
          >
            <Text style={styles.navButtonTitle}>登录 / 注册入口</Text>
            <Text style={styles.navButtonRoute}>/(auth)/login</Text>
          </Pressable>
        </Link>

        <Link href="/(tabs)/courses" asChild>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.navButton, pressed ? styles.buttonPressed : null]}
          >
            <Text style={styles.navButtonTitle}>进入主标签页（课程 / 计划 / 我的）</Text>
            <Text style={styles.navButtonRoute}>/(tabs)/courses</Text>
          </Pressable>
        </Link>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    gap: 16,
    backgroundColor: '#F8FAFC',
  },
  header: {
    gap: 4,
    paddingVertical: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 14,
    color: '#475569',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
  },
  metaText: {
    fontSize: 13,
    color: '#64748B',
  },
  statusBlock: {
    gap: 4,
    paddingVertical: 4,
  },
  statusPending: {
    fontSize: 14,
    fontWeight: '500',
    color: '#2563EB',
  },
  statusSuccess: {
    fontSize: 15,
    fontWeight: '600',
    color: '#15803D',
  },
  statusDegraded: {
    fontSize: 15,
    fontWeight: '600',
    color: '#B45309',
  },
  statusError: {
    fontSize: 15,
    fontWeight: '600',
    color: '#B91C1C',
  },
  detailText: {
    fontSize: 13,
    color: '#334155',
  },
  retryButton: {
    marginTop: 4,
    backgroundColor: '#1D4ED8',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  navButton: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    gap: 2,
  },
  navButtonTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  navButtonRoute: {
    fontSize: 12,
    color: '#64748B',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonPressed: {
    opacity: 0.8,
  },
});
