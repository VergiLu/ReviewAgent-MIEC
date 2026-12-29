import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { loadDemoFixtures } from '../../src/ai/fixtures';
import { createDemoLlmProvider } from '../../src/ai/llm/demo';
import { createApp, type AppServices } from '../../src/app';
import { createRequireAuth } from '../../src/middleware/auth';
import { JobWorker } from '../../src/services/jobWorker';

jest.setTimeout(60_000);

const runDbTests = process.env.RUN_INTEGRATION_TESTS === '1' && Boolean(process.env.DATABASE_URL);
const describeDb = runDbTests ? describe : describe.skip;

const SECRET = 'integration-secret-0123456789abcdef0123456789abcdef';
const FIXTURES = loadDemoFixtures();
const PDF_PATH = path.resolve(__dirname, '../../../seed/demo-course-1.pdf');

const silentLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

interface JobPollResult {
  id: string;
  status: string;
  progress: number;
  attempts: number;
  error: string | null;
  errorCode: string | null;
  materialId: string | null;
  courseId: string | null;
}

describeDb('materials, jobs and topics flow (integration)', () => {
  const prisma = new PrismaClient();
  let uploadsDir = '';
  let worker: JobWorker;
  let app: ReturnType<typeof createApp>;
  let tokenA = '';
  let tokenB = '';
  let userAId = '';
  let userBId = '';
  let courseAId = '';
  let uploadedMaterialId = '';
  let uploadedJobId = '';

  async function waitForJob(jobId: string, token: string): Promise<JobPollResult> {
    const deadline = Date.now() + 20_000;
    let last: JobPollResult | undefined;

    while (Date.now() < deadline) {
      const response = await request(app)
        .get(`/api/v1/jobs/${jobId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(200);
      last = response.body.data as JobPollResult;
      if (last.status === 'READY' || last.status === 'FAILED') {
        return last;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    throw new Error(`Job ${jobId} did not finish in time: ${JSON.stringify(last)}`);
  }

  beforeAll(async () => {
    await prisma.$connect();
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewagent-it-'));

    const unique = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    const userA = await prisma.user.create({
      data: {
        email: `it-a-${unique}@reviewagent.test`,
        passwordHash: 'not-used-in-integration-test',
        displayName: 'IT User A',
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: `it-b-${unique}@reviewagent.test`,
        passwordHash: 'not-used-in-integration-test',
        displayName: 'IT User B',
      },
    });
    userAId = userA.id;
    userBId = userB.id;

    const course = await prisma.course.create({
      data: {
        userId: userA.id,
        name: 'Database Systems',
        examDate: new Date('2027-01-15T00:00:00.000Z'),
        credits: 3,
        color: '#3B82F6',
      },
    });
    courseAId = course.id;

    worker = new JobWorker({
      prisma,
      uploadsDir,
      getLlm: () => createDemoLlmProvider({ fixtures: FIXTURES }),
      logger: silentLogger,
    });

    const services: AppServices = {
      prisma,
      worker,
      uploadsDir,
      authenticate: createRequireAuth(SECRET),
      fixtures: FIXTURES,
    };

    app = createApp({
      demoMode: true,
      checkDatabase: async () => true,
      services,
    });

    tokenA = jwt.sign({ sub: userA.id }, SECRET, { expiresIn: '1h' });
    tokenB = jwt.sign({ sub: userB.id }, SECRET, { expiresIn: '1h' });
  });

  afterAll(async () => {
    worker?.stop();
    try {
      await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
    } finally {
      await prisma.$disconnect();
      if (uploadsDir) {
        fs.rmSync(uploadsDir, { recursive: true, force: true });
      }
    }
  });

  it('shows DEMO_MODE placeholder topics (Sprint 1.6) before any material is uploaded', async () => {
    const response = await request(app)
      .get(`/api/v1/courses/${courseAId}/topics`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(response.status).toBe(200);
    expect(response.body.data.topics.length).toBe(8);
    expect(response.body.data.topics[0].id).toMatch(/^demo_topic_/);
    expect(response.body.data.topics[0].name).toBe('Relational Model and SQL Joins');
  });

  it('uploads a PDF, parses pages and chunks, extracts 8 topics, accepts manual topics and regenerates', async () => {
    const upload = await request(app)
      .post(`/api/v1/courses/${courseAId}/materials`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', PDF_PATH)
      .expect(201);

    expect(upload.body.data).toMatchObject({
      status: 'PENDING',
      pageCount: null,
    });
    expect(typeof upload.body.data.materialId).toBe('string');
    expect(typeof upload.body.data.jobId).toBe('string');
    uploadedMaterialId = upload.body.data.materialId;
    uploadedJobId = upload.body.data.jobId;

    const job = await waitForJob(uploadedJobId, tokenA);
    expect(job).toMatchObject({
      status: 'READY',
      progress: 100,
      attempts: 1,
      error: null,
      errorCode: null,
      materialId: uploadedMaterialId,
      courseId: courseAId,
    });

    const materials = await request(app)
      .get(`/api/v1/courses/${courseAId}/materials`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(materials.body.data.materials).toHaveLength(1);
    expect(materials.body.data.materials[0]).toMatchObject({
      id: uploadedMaterialId,
      status: 'READY',
      pageCount: 6,
      latestJobId: uploadedJobId,
    });

    const chunks = await prisma.chunk.findMany({ where: { materialId: uploadedMaterialId } });
    expect(chunks.length).toBeGreaterThanOrEqual(6);
    for (const chunk of chunks) {
      expect(chunk.page).toBeGreaterThanOrEqual(1);
      expect(chunk.page).toBeLessThanOrEqual(6);
      expect(chunk.tokenCount).toBeGreaterThan(0);
      expect(chunk.text.length).toBeGreaterThan(0);
    }

    const topicsResponse = await request(app)
      .get(`/api/v1/courses/${courseAId}/topics`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const topics = topicsResponse.body.data.topics as Array<{
      id: string;
      name: string;
      sourcePage: number;
      sourceType: string;
      materialId: string | null;
    }>;
    expect(topics).toHaveLength(8);
    expect(topics[0]).toMatchObject({
      name: 'Relational Model and SQL Joins',
      sourcePage: 1,
      sourceType: 'AI_EXTRACTED',
      materialId: uploadedMaterialId,
    });
    expect(topics.every((topic) => topic.sourcePage >= 1 && topic.sourcePage <= 6)).toBe(true);

    const manual = await request(app)
      .post(`/api/v1/courses/${courseAId}/topics`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Manual SQL Review',
        summary: 'Added by hand as fallback',
        importance: 4,
        difficulty: 3,
        minutes: 30,
        sourcePage: 2,
      })
      .expect(201);
    expect(manual.body.data).toMatchObject({
      name: 'Manual SQL Review',
      sourceType: 'MANUAL',
      materialId: null,
      sourcePage: 2,
    });

    const afterManual = await request(app)
      .get(`/api/v1/courses/${courseAId}/topics`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(afterManual.body.data.topics).toHaveLength(9);

    const regenerate = await request(app)
      .post(`/api/v1/courses/${courseAId}/topics/regenerate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ materialId: uploadedMaterialId })
      .expect(202);
    expect(regenerate.body.data.status).toBe('PENDING');

    const regenJob = await waitForJob(regenerate.body.data.jobId, tokenA);
    expect(regenJob.status).toBe('READY');

    const afterRegenerate = await request(app)
      .get(`/api/v1/courses/${courseAId}/topics`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const regeneratedTopics = afterRegenerate.body.data.topics as Array<{
      name: string;
      sourceType: string;
    }>;
    expect(regeneratedTopics).toHaveLength(9);
    expect(regeneratedTopics.filter((topic) => topic.sourceType === 'MANUAL')).toHaveLength(1);
    expect(regeneratedTopics.filter((topic) => topic.sourceType === 'AI_EXTRACTED')).toHaveLength(
      8,
    );
  });

  it('rejects non-PDF, missing and oversized files and handles corrupt PDFs via retry', async () => {
    const nonPdf = await request(app)
      .post(`/api/v1/courses/${courseAId}/materials`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', Buffer.from('not a pdf'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(400);
    expect(nonPdf.body.error).toMatchObject({ code: 'INVALID_FILE_TYPE' });

    const noFile = await request(app)
      .post(`/api/v1/courses/${courseAId}/materials`)
      .set('Authorization', `Bearer ${tokenA}`)
      .field('note', 'missing file')
      .expect(400);
    expect(noFile.body.error).toMatchObject({ code: 'VALIDATION_ERROR' });

    const oversizedBuffer = Buffer.alloc(20 * 1024 * 1024 + 1, 0x20);
    oversizedBuffer.write('%PDF-', 0, 'latin1');
    const oversized = await request(app)
      .post(`/api/v1/courses/${courseAId}/materials`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', oversizedBuffer, { filename: 'huge.pdf', contentType: 'application/pdf' })
      .expect(413);
    expect(oversized.body.error).toMatchObject({ code: 'FILE_TOO_LARGE' });

    const corrupt = await request(app)
      .post(`/api/v1/courses/${courseAId}/materials`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', Buffer.from('%PDF-1.4 this is not a real pdf body'), {
        filename: 'corrupt.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    const failedJob = await waitForJob(corrupt.body.data.jobId, tokenA);
    expect(failedJob.status).toBe('FAILED');
    expect(failedJob.errorCode).toBe('INTERNAL_ERROR');

    const failedMaterial = await prisma.material.findUnique({
      where: { id: corrupt.body.data.materialId },
    });
    expect(failedMaterial?.status).toBe('FAILED');

    const retry = await request(app)
      .post(`/api/v1/jobs/${corrupt.body.data.jobId}/retry`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(202);
    expect(retry.body.data.status).toBe('PENDING');

    const retriedJob = await waitForJob(corrupt.body.data.jobId, tokenA);
    expect(retriedJob.status).toBe('FAILED');
    expect(retriedJob.attempts).toBe(2);
  });

  it('enforces authentication, ownership and retry state rules', async () => {
    await request(app).get(`/api/v1/courses/${courseAId}/materials`).expect(401);

    const forbiddenMaterials = await request(app)
      .get(`/api/v1/courses/${courseAId}/materials`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);
    expect(forbiddenMaterials.body.error).toMatchObject({ code: 'FORBIDDEN' });

    await request(app)
      .get(`/api/v1/courses/${courseAId}/topics`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app)
      .get(`/api/v1/jobs/${uploadedJobId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app)
      .get('/api/v1/courses/does_not_exist/materials')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);

    const retryReady = await request(app)
      .post(`/api/v1/jobs/${uploadedJobId}/retry`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400);
    expect(retryReady.body.error).toMatchObject({ code: 'VALIDATION_ERROR' });

    const unknownJob = await request(app)
      .get('/api/v1/jobs/does_not_exist')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);
    expect(unknownJob.body.error).toMatchObject({ code: 'NOT_FOUND' });
  });
});
