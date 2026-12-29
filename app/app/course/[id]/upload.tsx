import { useLocalSearchParams, useRouter } from 'expo-router';
import { getContentClient } from '../../../src/api/contentClient';
import { UploadMaterialScreen } from '../../../src/screens/UploadMaterialScreen';

/** Screen 4 route: `app/app/course/[id]/upload.tsx` (layout spec: docs/design/8屏线框规范.md §8). */
export default function UploadMaterialRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[]; manual?: string | string[] }>();
  const courseId = Array.isArray(params.id) ? params.id[0] : params.id;
  const manualParam = Array.isArray(params.manual) ? params.manual[0] : params.manual;

  if (!courseId) {
    return null;
  }

  return (
    <UploadMaterialScreen
      courseId={courseId}
      client={getContentClient()}
      initialManualTopicOpen={manualParam === '1'}
      onBack={() => {
        router.back();
      }}
      onViewOutline={() => {
        router.replace({ pathname: '/course/[id]', params: { id: courseId } });
      }}
    />
  );
}
