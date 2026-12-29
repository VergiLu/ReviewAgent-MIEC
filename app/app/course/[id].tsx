import { useLocalSearchParams, useRouter } from 'expo-router';
import { getContentClient } from '../../src/api/contentClient';
import { CourseDetailScreen } from '../../src/screens/CourseDetailScreen';

/** Screen 3 route: `app/app/course/[id].tsx` (layout spec: docs/design/8屏线框规范.md §7). */
export default function CourseDetailRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const courseId = Array.isArray(params.id) ? params.id[0] : params.id;

  if (!courseId) {
    return null;
  }

  return (
    <CourseDetailScreen
      courseId={courseId}
      client={getContentClient()}
      onBack={() => {
        router.back();
      }}
      onOpenUpload={() => {
        router.push({ pathname: '/course/[id]/upload', params: { id: courseId } });
      }}
      onOpenManualTopics={() => {
        router.push({ pathname: '/course/[id]/upload', params: { id: courseId, manual: '1' } });
      }}
      onOpenTopic={(topicId) => {
        router.push({ pathname: '/topic/[id]/review', params: { id: topicId } });
      }}
      onOpenPlan={() => {
        router.push('/(tabs)/plan');
      }}
    />
  );
}
