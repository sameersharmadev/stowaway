import { NextResponse } from 'next/server';
import { z } from 'zod';

const DisclosureRequestSchema = z.object({
  projectTitle: z.string().min(1).max(120),
  engineHint: z.enum(['godot', 'unity', 'other']),
  counts: z.object({
    total: z.number().int().min(0).max(500_000),
    preGenAi: z.number().int().min(0).max(500_000),
    liveGenAi: z.number().int().min(0).max(500_000),
    unverified: z.number().int().min(0).max(500_000),
    sourcePaired: z.number().int().min(0).max(500_000).optional(),
    flaggedMetadata: z.number().int().min(0).max(500_000).optional(),
    flaggedPlaceholder: z.number().int().min(0).max(500_000).optional(),
  }),
  coverage: z
    .object({
      webpNoExif: z.number().int().min(0).max(500_000).optional(),
      strippedJpg: z.number().int().min(0).max(500_000).optional(),
      lackSourceFiles: z.number().int().min(0).max(500_000).optional(),
    })
    .optional(),
});

function buildFallbackDraft(input: z.infer<typeof DisclosureRequestSchema>) {
  const { projectTitle, counts, coverage } = input;

  const preGenerated =
    counts.preGenAi > 0
      ? `${projectTitle} flagged ${counts.preGenAi} pre-generated AI asset(s) during local scanning. Replace any temporary placeholders before shipping or clearly describe which art, UI, or audio assets were created with generative AI.`
      : `No pre-generated AI metadata or placeholder matches were flagged in the scanned files for ${projectTitle}.${counts.unverified > 0 ? ` ${counts.unverified} asset(s) remain unverified and should be reviewed manually before submitting.` : ''}`;

  const liveGenerated =
    counts.liveGenAi > 0
      ? `${projectTitle} flagged ${counts.liveGenAi} runtime AI code file(s). If shipped, explain what content is generated during play, describe guardrails that prevent illegal output, and confirm paid external services follow Steam rules.`
      : `No live-generated AI SDK imports or endpoints were flagged in the scanned code for ${projectTitle}.`;

  const blindSpots: string[] = [];
  if ((coverage?.webpNoExif ?? 0) > 0) blindSpots.push(`${coverage!.webpNoExif} WebP file(s) lacked EXIF/XMP`);
  if ((coverage?.strippedJpg ?? 0) > 0) blindSpots.push(`${coverage!.strippedJpg} stripped JPEG(s)`);

  return {
    preGenerated,
    liveGenerated,
    note:
      blindSpots.length > 0
        ? `Starting draft only, not legal advice. Blind spots: ${blindSpots.join('; ')}.`
        : 'Starting draft only, not legal advice.',
  };
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = DisclosureRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const bedrockRegion = process.env.BEDROCK_REGION;
  const bedrockModelId = process.env.BEDROCK_MODEL_ID;

  // When Amplify Gen 3 Bedrock integration is connected (BEDROCK_REGION + BEDROCK_MODEL_ID injected),
  // install @aws-sdk/client-bedrock-runtime and invoke ConverseCommand using ONLY the structured JSON summary.
  if (!bedrockRegion || !bedrockModelId) {
    return NextResponse.json({
      source: 'local-fallback',
      bedrockConfigured: false,
      ...buildFallbackDraft(input),
    });
  }

  return NextResponse.json({
    source: 'bedrock-pending-sdk',
    bedrockConfigured: true,
    region: bedrockRegion,
    modelId: bedrockModelId,
    ...buildFallbackDraft(input),
  });
}
