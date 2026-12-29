import type { PrismaClient } from '@prisma/client';
import { HttpError } from '../lib/http';

export interface CourseAccessRecord {
  id: string;
  name: string;
  userId: string;
}

/**
 * Shared `requireOwner` check for course-scoped resources:
 * 404 when the course does not exist, 403 when it belongs to another user.
 */
export async function assertCourseAccess(
  prisma: PrismaClient,
  courseId: string,
  userId: string,
): Promise<CourseAccessRecord> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, name: true, userId: true },
  });

  if (!course) {
    throw new HttpError(404, 'NOT_FOUND', 'Course not found');
  }
  if (course.userId !== userId) {
    throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this course');
  }
  return course;
}
