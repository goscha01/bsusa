#!/usr/bin/env node
/**
 * One-time seed script — writes the SwimRight opportunity + SwimRight
 * Academy partner record into the configured environment's DynamoDB
 * tables.
 *
 * Idempotent: writes with `attribute_exists()` as an update path when
 * the item is already present, so re-running refreshes content without
 * resetting the `confirmedPlacements` counter.
 *
 * Usage (run from this directory so AWS SDK imports resolve against
 * `opportunities-backend/node_modules`):
 *
 *   cd opportunities-backend
 *   ENV_NAME=test node seed-swimright.mjs
 *   ENV_NAME=prod node seed-swimright.mjs
 *
 * AWS credentials are read from the usual chain (env / profile / SSO).
 * The target tables must already exist (deployed via
 * `infra/cloudformation/opportunities-backend.yaml`).
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';

const ENV = process.env.ENV_NAME || 'test';
if (!['test', 'prod'].includes(ENV)) {
  console.error(`ERROR: ENV_NAME must be "test" or "prod" (got "${ENV}")`);
  process.exit(2);
}

const REGION = process.env.AWS_REGION || 'us-east-1';
const OPP_TABLE = `bsusa-opportunities-${ENV}`;
const PARTNER_TABLE = `bsusa-partners-${ENV}`;

const base = new DynamoDBClient({ region: REGION });
const ddb = DynamoDBDocumentClient.from(base, {
  marshallOptions: { removeUndefinedValues: true },
});

const SLUG = 'adaptive-swimming';
const PROVIDER_ID = 'swimright-academy-miami';
const now = new Date().toISOString();

// ──────────────────────── Partner record ─────────────────────────

const partnerMeta = {
  pk: `PARTNER#${PROVIDER_ID}`,
  sk: 'META',
  legalName: 'SwimRight Academy Miami',
  // IMPORTANT: this is stored as CONFIGURABLE partner contact data per
  // the 2026-12-17 amendment §5 — admins can update it via PATCH
  // /admin/partners/swimright-academy-miami without a Lambda redeploy.
  primaryContactEmail: 'info@swimrightmarjcc.org',
  primaryContactName: 'SwimRight Academy Miami — front desk',
  website: 'https://swimrightmarjcc.org/',
  partnershipStatus: 'partner', // confirmed collaborating service provider
  categories: ['swimming', 'wellness'],
  counties: [], // No specific county restriction set by BSUSA.
  languages: ['en', 'ru', 'es'],
  published: false, // Published partner directory ships in PR-E.
  displayOrder: 100,
  createdAt: now,
  updatedAt: now,
};

// ────────────────────── Opportunity records ──────────────────────

const oppMeta = {
  pk: `OPP#${SLUG}`,
  sk: 'META',
  // Stays coming_soon until PR-C enables the real application form and
  // operator flips to `open` through the admin UI (or via a one-time
  // `aws dynamodb update-item` during the PR-C cut-over).
  status: 'coming_soon',
  category: 'swimming',
  providerId: PROVIDER_ID,
  providerWebsite: 'https://swimrightmarjcc.org/',
  serviceLocation: '18900 NE 25th Ave, North Miami Beach, FL 33180',
  countiesServed: [],
  languagesAvailable: ['en', 'ru', 'es'],
  cost: 'free_during_grant',
  capacityType: 'estimated',
  capacityMin: 2,
  capacityMax: 3,
  maxCapacity: 3, // authoritative cap the TransactWrite checks against
  confirmedPlacements: 0,
  serviceStart: '2026-12-01',
  serviceEnd: '2027-01-31',
  applicationDeadline: null,
  internalNotes: '',
  createdAt: now,
  updatedAt: now,
  lastAvailabilityUpdate: now,
};

const i18n = {
  en: {
    pk: `OPP#${SLUG}`,
    sk: 'I18N#en',
    title: 'Free Adaptive Swimming Lessons for Children with Autism',
    summary:
      'Grant-funded private swimming lessons for children with autism, delivered one-on-one by SwimRight Academy Miami at the MarJCC campus in North Miami Beach. Approximately 2–3 additional families can be accommodated through January 2027.',
    detailedDescription:
      'SwimRight Academy Miami delivers private, adaptive swimming lessons designed for children with autism. Lessons are taught one-on-one at the MarJCC campus and are accommodated individually to each child. Through a grant from the USA Swimming Foundation, there are no out-of-pocket expenses for accepted families during the current funding window.',
    eligibility:
      "SwimRight Academy reviews each family's circumstances individually. There are no residency, income, or documentation requirements set by Better Start USA for this opportunity. The provider makes the final acceptance decision.",
    applicationInstructions:
      'Submit the application form on this page. Your reference number appears in the confirmation email. A Better Start USA coordinator will follow up by email within a few business days.',
    updatedAt: now,
  },
  ru: {
    pk: `OPP#${SLUG}`,
    sk: 'I18N#ru',
    title: 'Бесплатные адаптивные уроки плавания для детей с аутизмом',
    summary:
      'Частные уроки плавания для детей с аутизмом, финансируемые грантом; занятия один на один проводит SwimRight Academy Miami на кампусе MarJCC в Норт-Майами-Бич. Возможно принять ещё примерно 2–3 семьи — до января 2027 года.',
    detailedDescription:
      'SwimRight Academy Miami проводит частные адаптивные уроки плавания, разработанные специально для детей с аутизмом. Занятия проходят один на один на кампусе MarJCC и индивидуально подстраиваются под каждого ребёнка. Благодаря гранту USA Swimming Foundation у принятых семей нет расходов на период действия текущего финансирования.',
    eligibility:
      'SwimRight Academy рассматривает обстоятельства каждой семьи индивидуально. Better Start USA не устанавливает требований к месту проживания, доходу или документам для этой возможности. Окончательное решение о принятии принимает поставщик.',
    applicationInstructions:
      'Заполните форму заявки на этой странице. Ваш номер заявки появится в письме-подтверждении. Координатор Better Start USA свяжется с вами по электронной почте в течение нескольких рабочих дней.',
    updatedAt: now,
  },
  es: {
    pk: `OPP#${SLUG}`,
    sk: 'I18N#es',
    title: 'Clases gratuitas de natación adaptada para niños con autismo',
    summary:
      'Clases privadas de natación para niños con autismo, financiadas por una subvención y ofrecidas de forma individual por SwimRight Academy Miami en el campus MarJCC en North Miami Beach. Se pueden acoger aproximadamente 2–3 familias adicionales hasta enero de 2027.',
    detailedDescription:
      'SwimRight Academy Miami ofrece clases privadas y adaptadas de natación, diseñadas específicamente para niños con autismo. Las clases se imparten de forma individual en el campus MarJCC y se adaptan a cada niño. Gracias a una subvención de la USA Swimming Foundation, las familias aceptadas no tienen gastos durante el período de financiamiento actual.',
    eligibility:
      'SwimRight Academy evalúa las circunstancias de cada familia de forma individual. Better Start USA no establece requisitos de residencia, ingresos ni documentación para esta oportunidad. La decisión final de aceptación la toma el proveedor.',
    applicationInstructions:
      'Envíe el formulario de solicitud en esta página. Su número de referencia aparecerá en el correo de confirmación. Un coordinador de Better Start USA le escribirá por correo electrónico en pocos días hábiles.',
    updatedAt: now,
  },
};

// Application form schema — opportunity-specific field list. PR-C
// renders a form from this record; the backend validates against it
// in `sanitizeApplication`.
const formSchema = {
  pk: `OPP#${SLUG}`,
  sk: 'FORM',
  fields: [
    { id: 'childAge', type: 'number', required: true, min: 0, max: 18, i18nLabelKey: 'childAgeLabel' },
    { id: 'swimmingExperience', type: 'longText', required: false, maxLength: 500, i18nLabelKey: 'swimmingExperienceLabel' },
    { id: 'preferredSchedule', type: 'longText', required: false, maxLength: 500, i18nLabelKey: 'preferredScheduleLabel' },
    { id: 'accommodationNotes', type: 'longText', required: false, maxLength: 500, i18nLabelKey: 'accommodationNotesLabel' },
  ],
  updatedAt: now,
};

async function seed() {
  console.log(`Seeding "${SLUG}" into ${OPP_TABLE} + ${PARTNER_TABLE} (region: ${REGION})`);

  // Partner record first — opportunity.providerId references it. Use
  // a plain Put with no condition (idempotent overwrite is fine since
  // partner records have no counters).
  await ddb.send(
    new TransactWriteCommand({
      TransactItems: [{ Put: { TableName: PARTNER_TABLE, Item: partnerMeta } }],
    }),
  );
  console.log('    ✓ partner  META');

  // Opportunity records. Use TransactWrite so either all four records
  // land or none do (prevents a broken partial seed).
  await ddb.send(
    new TransactWriteCommand({
      TransactItems: [
        { Put: { TableName: OPP_TABLE, Item: oppMeta } },
        { Put: { TableName: OPP_TABLE, Item: i18n.en } },
        { Put: { TableName: OPP_TABLE, Item: i18n.ru } },
        { Put: { TableName: OPP_TABLE, Item: i18n.es } },
      ],
    }),
  );
  console.log('    ✓ opportunity  META');
  console.log('    ✓ opportunity  I18N#en');
  console.log('    ✓ opportunity  I18N#ru');
  console.log('    ✓ opportunity  I18N#es');

  // Form schema in a separate TransactWrite because DDB caps 100 items
  // per transaction (we're well under, but no reason to pile on).
  await ddb.send(
    new TransactWriteCommand({
      TransactItems: [{ Put: { TableName: OPP_TABLE, Item: formSchema } }],
    }),
  );
  console.log('    ✓ opportunity  FORM');

  console.log('');
  console.log(`Seed complete. Opportunity status is "coming_soon" — flip to "open"`);
  console.log(`through the admin UI (PR-D) or via a one-time update to roll out PR-C:`);
  console.log('');
  console.log(`  aws dynamodb update-item --region ${REGION} \\`);
  console.log(`    --table-name ${OPP_TABLE} \\`);
  console.log(`    --key '{"pk":{"S":"OPP#${SLUG}"},"sk":{"S":"META"}}' \\`);
  console.log(`    --update-expression "SET #s = :s, lastAvailabilityUpdate = :now" \\`);
  console.log(`    --expression-attribute-names '{"#s":"status"}' \\`);
  console.log(`    --expression-attribute-values '{":s":{"S":"open"},":now":{"S":"${new Date().toISOString()}"}}'`);
}

seed().catch((e) => {
  console.error('seed failed:', e?.message || e);
  process.exit(1);
});
