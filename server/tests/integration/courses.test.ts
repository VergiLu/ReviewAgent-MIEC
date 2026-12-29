import { existsSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import {
  courseDetailDataSchema,
  courseListDataSchema,
  courseSummarySchema,
  type AuthResponseData,
} from '@review-agent/shared';
import { createTestApi, describeDb } from '../support/api';

jest.setTimeout(40000);
const base = '/api/v1/courses';
const sample = { name: 'Algorithms', examDate: '2028-02-29', credits: 2.5, color: '#0F766E' };

describeDb('course CRUD, ownership and the content pipeline', () => {
  let api: ReturnType<typeof createTestApi>;
  let owner: AuthResponseData;
  let other: AuthResponseData;
  const header = () => 'Bearer ' + owner.accessToken;
  const create = async (name: string, examDate = sample.examDate) => {
    const response = await request(api.app)
      .post(base)
      .set('Authorization', header())
      .send({
        ...sample,
        name,
        examDate,
        userId: other.user.id,
      })
      .expect(201);
    return courseSummarySchema.parse(response.body.data);
  };

  beforeAll(async () => {
    api = createTestApi();
    const user = (key: string) =>
      api.auth.register({
        email: api.email(key),
        displayName: key,
        password: 'CoursesTest1',
      });
    owner = await user('first');
    other = await user('other');
  });
  afterAll(async () => api.close());

  it('protects all methods and rejects missing dates, invalid leap days, colors and credit weights', async () => {
    await request(api.app).get(base).expect(401);
    await request(api.app).post(base).send(sample).expect(401);
    await request(api.app)
      .get(base + '/missing')
      .expect(401);
    await request(api.app)
      .delete(base + '/missing')
      .expect(401);
    await request(api.app)
      .patch(base + '/missing')
      .send(sample)
      .expect(401);
    for (const change of [
      { examDate: undefined },
      { examDate: '2027-02-29' },
      { examDate: '2026-13-40' },
      { examDate: '2027-05-01T00:00:00Z' },
      { credits: 0 },
      { color: 'blue' },
      { name: '  ' },
    ]) {
      const res = await request(api.app)
        .post(base)
        .set('Authorization', header())
        .send({ ...sample, ...change })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('stores dates as UTC calendar days, sorts them, supports partial edits and hides ownership fields', async () => {
    const later = await create('  Networks  ', '2028-03-01');
    const leap = await create(sample.name);
    expect(leap.examDate).toBe('2028-02-29');
    expect(later.name).toBe('Networks');
    expect(later.daysUntilExam - leap.daysUntilExam).toBe(1);
    const res = await request(api.app).get(base).set('Authorization', header()).expect(200);
    const list = courseListDataSchema.parse(res.body.data).courses;
    expect(list.map((c) => c.id)).toEqual([leap.id, later.id]);
    expect(res.body.data.courses[0]).not.toHaveProperty('userId');
    const target = base + '/' + later.id;
    for (const change of [{}, { examDate: '2028-02-30' }, { userId: other.user.id }]) {
      await request(api.app).patch(target).set('Authorization', header()).send(change).expect(400);
    }
    const update = await request(api.app)
      .patch(target)
      .set('Authorization', header())
      .send({ examDate: '2028-02-28', color: '#123456' })
      .expect(200);
    expect(courseSummarySchema.parse(update.body.data)).toMatchObject({
      name: 'Networks',
      credits: 2.5,
      color: '#123456',
      examDate: '2028-02-28',
    });
    const detail = await request(api.app).get(target).set('Authorization', header()).expect(200);
    expect(courseDetailDataSchema.parse(detail.body.data)).toMatchObject({
      topics: [],
      materials: [],
      topicCount: 0,
      avgMastery: 0,
      planCompletionRate: 0,
      examDate: '2028-02-28',
    });
  });

  it('never lists or changes another account’s course and distinguishes 403 from 404', async () => {
    const c = await create('Restricted');
    const foreign = 'Bearer ' + other.accessToken;
    const target = base + '/' + c.id;
    const list = await request(api.app).get(base).set('Authorization', foreign).expect(200);
    expect(list.body.data.courses).toEqual([]);
    for (const operation of [
      request(api.app).get(target),
      request(api.app).patch(target).send({ name: 'no' }),
      request(api.app).delete(target),
    ]) {
      const response = await operation.set('Authorization', foreign).expect(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }
    await request(api.app)
      .get(base + '/missing')
      .set('Authorization', header())
      .expect(404);
    const result = await request(api.app).get(target).set('Authorization', header()).expect(200);
    expect(result.body.data.name).toBe(c.name);
  });

  it('keeps both outlines and their source materials distinct in a single course', async () => {
    const course = await create('Database Systems');
    const target = base + '/' + course.id;
    const sources = [
      ['demo-course-1.pdf', 'Relational Model and SQL Joins'],
      ['demo-course-2.pdf', 'Processes and Threads'],
    ] as const;
    for (const [filename] of sources) {
      await request(api.app)
        .post(target + '/materials')
        .set('Authorization', header())
        .attach('file', path.join(__dirname, '../../../seed/', filename))
        .expect(201);
    }
    await api.worker.whenIdle();
    const response = await request(api.app).get(target).set('Authorization', header()).expect(200);
    const detail = courseDetailDataSchema.parse(response.body.data);
    expect(detail).toMatchObject({ materialCount: 2, topicCount: 16 });
    for (const [filename, topicName] of sources) {
      const material = detail.materials.find((m) => m.fileName === filename);
      expect(material).toMatchObject({ status: 'READY', pageCount: 6 });
      const topics = detail.topics.filter((topic) => topic.materialId === material?.id);
      expect(topics).toHaveLength(8);
      expect(topics.map((topic) => topic.name)).toContain(topicName);
    }
  });

  it.each(['Database Systems', 'Operating Systems'])(
    'exposes 8 sourced topics for %s, then cascades deletion to jobs, files and plans',
    async (name) => {
      const course = await create(name);
      const target = base + '/' + course.id;
      const filename = name === 'Database Systems' ? 'demo-course-1.pdf' : 'demo-course-2.pdf';
      const upload = await request(api.app)
        .post(target + '/materials')
        .set('Authorization', header())
        .attach('file', path.join(__dirname, '../../../seed/', filename))
        .expect(201);
      const { materialId, jobId } = upload.body.data;
      expect(upload.body.data.status).toBe('PENDING');
      await api.worker.whenIdle();
      const diskPath = path.join(api.uploadsDir, materialId + '.pdf');
      expect(existsSync(diskPath)).toBe(true);
      const topics = await api.prisma.topic.findMany({ where: { courseId: course.id } });
      expect(topics).toHaveLength(8);
      await api.prisma.topic.update({ where: { id: topics[0].id }, data: { mastery: 0.8 } });
      await api.prisma.planItem.createMany({
        data: topics.slice(0, 2).map((t, i) => ({
          courseId: course.id,
          topicId: t.id,
          date: new Date('2027-01-01'),
          minutes: 20,
          type: 'LEARN',
          status: i === 0 ? 'DONE' : 'PENDING',
        })),
      });
      const detail = await request(api.app).get(target).set('Authorization', header()).expect(200);
      const data = courseDetailDataSchema.parse(detail.body.data);
      expect(data).toMatchObject({
        topicCount: 8,
        materialCount: 1,
        avgMastery: 0.1,
        totalPlanItems: 2,
        completedPlanItems: 1,
        planCompletionRate: 0.5,
      });
      expect(data.materials[0]).toMatchObject({
        pageCount: 6,
        latestJobId: jobId,
        status: 'READY',
      });
      expect(detail.body.data.materials[0]).not.toHaveProperty('fileUrl');
      expect(
        data.topics.every(
          (t) =>
            t.materialId === materialId && t.sourcePage && t.sourcePage >= 1 && t.sourcePage <= 6,
        ),
      ).toBe(true);
      const list = await request(api.app).get(base).set('Authorization', header()).expect(200);
      expect(
        courseListDataSchema.parse(list.body.data).courses.find((c) => c.id === course.id),
      ).toMatchObject({ avgMastery: 0.1, topicCount: 8, materialCount: 1 });
      const deleted = await request(api.app)
        .delete(target)
        .set('Authorization', header())
        .expect(204);
      expect(deleted.text).toBe('');
      expect(existsSync(diskPath)).toBe(false);
      await request(api.app).get(target).set('Authorization', header()).expect(404);
      const where = { courseId: course.id };
      expect(
        await Promise.all([
          api.prisma.topic.count({ where }),
          api.prisma.planItem.count({ where }),
          api.prisma.job.count({ where }),
          api.prisma.material.count({ where }),
          api.prisma.chunk.count({ where: { materialId } }),
        ]),
      ).toEqual([0, 0, 0, 0, 0]);
    },
  );
});
