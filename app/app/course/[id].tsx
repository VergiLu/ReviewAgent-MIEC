import { useCallback, useState } from 'react';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { getContentClient } from '../../src/api/contentClient';
import { CourseDetailScreen } from '../../src/screens/CourseDetailScreen';

/** Screen 3 route: `app/app/course/[id].tsx` (layout spec: docs/design/8屏线框规范.md §7). */
export default function CourseDetailRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const courseId = Array.isArray(params.id) ? params.id[0] : params.id;
  const [focused, setFocused] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  if (!courseId) {
    return <Redirect href="/(tabs)/courses" />;
  }

  return (
    <CourseDetailScreen
      key={courseId}
      courseId={courseId}
      focused={focused}
      client={getContentClient()}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)/courses');
      }}
      onOpenUpload={() => {
        router.push({ pathname: '/course/[id]/upload', params: { id: courseId } });
      }}
      onOpenManualTopics={() => {
        router.push({ pathname: '/course/[id]/upload', params: { id: courseId, manual: '1' } });
      }}
    />
  );
}
