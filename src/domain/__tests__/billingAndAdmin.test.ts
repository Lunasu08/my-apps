import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  computeDeterministicSandboxSignature,
  evaluateSubscriptionEntitlement,
} from '@/src/domain';
import {
  DEMO_SANDBOX_WEBHOOK_KEY,
  MockDataAdapter,
} from '@/src/data/MockDataAdapter';
import { mn } from '@/src/i18n/mn';

function createFreshAdapter(tag: string) {
  return new MockDataAdapter(`test_billing_${tag}_${Date.now()}_${Math.random()}`);
}

describe('§15 Тест 56–67 — Захиалга, QPay Sandbox, Зөвхөн унших горим, Админ ба Хууль', () => {
  it('Тест 56: Шинэ гэр бүл 7 хоногийн үнэгүй туршилтаар эхэлж, давтан туршилтын эрсдэл (risk_flag) бүртгэгдэнэ', async () => {
    const adapter = createFreshAdapter('t56');
    const snap = await adapter.getSnapshot();

    expect(snap.subscription.status).toBe('trialing');
    const ent = evaluateSubscriptionEntitlement(snap.subscription);
    expect(ent.effectiveStatus).toBe('trialing');
    expect(ent.isReadOnly).toBe(false);
    expect(ent.daysRemaining).toBeGreaterThanOrEqual(6);
    expect(ent.daysRemaining).toBeLessThanOrEqual(7);

    // Анхны бүртгэл эрсдэлгүй
    expect(snap.trialClaims).toHaveLength(1);
    expect(snap.trialClaims[0].riskFlag).toBe(false);

    // Ижил эзэмшигч дахин шинэ гэр бүл дээр туршилт идэвхжүүлэхэд riskFlag=true тэмдэглэгдэнэ
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const secondClaim = await adapter.registerDemoTrialClaim(
      owner.userId,
      'demo_family_second',
      'Хоёр дахь гэр бүл',
    );
    expect(secondClaim.riskFlag).toBe(true);
    expect(secondClaim.riskReason).toBeTruthy();
  });

  it('Тест 57: Багцын үнэ тохируулаагүй (priceMnt=null) үед нэхэмжлэх үүсгэхгүй; админ үнэ тохируулснаар үүснэ', async () => {
    const adapter = createFreshAdapter('t57');
    const snap = await adapter.getSnapshot();
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const plan = snap.subscriptionPlans[0];

    // Анхдагчаар үнэ null (хатуу үнэ зохиогоогүй)
    expect(plan.priceMnt).toBeNull();

    await expect(
      adapter.createSubscriptionInvoice({
        actorId: owner.userId,
        planId: plan.id,
        idempotencyKey: 'inv_fail_unpriced',
      }),
    ).rejects.toThrow(/үнэ/i);

    // Апп админ үнэ тохируулна
    const updatedPlan = await adapter.adminUpdateSubscriptionPlan({
      actorId: 'app_admin_1',
      isAppAdmin: true,
      planId: plan.id,
      name: plan.name,
      priceMnt: 14900,
      maxChildren: 6,
      maxGuardians: 4,
      isActive: true,
    });
    expect(updatedPlan.priceMnt).toBe(14900);

    // Одоо эзэмшигч нэхэмжлэх үүсгэнэ
    const invoice = await adapter.createSubscriptionInvoice({
      actorId: owner.userId,
      planId: plan.id,
      idempotencyKey: 'inv_ok_1',
    });
    expect(invoice.amountMnt).toBe(14900);
    expect(invoice.status).toBe('pending');
    expect(invoice.provider).toBe('qpay_sandbox');
    expect(invoice.qrPayload).toContain('QPAY_SANDBOX');
  });

  it('Тест 58: QPay sandbox дээр нэг гэр бүлд хүлээгдэж буй давхар pending нэхэмжлэх үүсэхгүй', async () => {
    const adapter = createFreshAdapter('t58');
    const snap = await adapter.getSnapshot();
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const plan = snap.subscriptionPlans[0];

    await adapter.adminUpdateSubscriptionPlan({
      actorId: 'app_admin_1',
      isAppAdmin: true,
      planId: plan.id,
      name: plan.name,
      priceMnt: 12000,
      maxChildren: 6,
      maxGuardians: 4,
      isActive: true,
    });

    const first = await adapter.createSubscriptionInvoice({
      actorId: owner.userId,
      planId: plan.id,
      idempotencyKey: 'inv_first',
    });
    const second = await adapter.createSubscriptionInvoice({
      actorId: owner.userId,
      planId: plan.id,
      idempotencyKey: 'inv_second',
    });

    expect(second.id).toBe(first.id);
    const nextSnap = await adapter.getSnapshot();
    const pendingCount = nextSnap.subscriptionInvoices.filter(
      (i) => i.status === 'pending',
    ).length;
    expect(pendingCount).toBe(1);
  });

  it('Тест 59: qpay-webhook хүчинтэй гарын үсэг ба таарсан дүнтэй үед захиалгыг active болгож 1 сар сунгана', async () => {
    const adapter = createFreshAdapter('t59');
    const snap = await adapter.getSnapshot();
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const plan = snap.subscriptionPlans[0];

    await adapter.adminUpdateSubscriptionPlan({
      actorId: 'app_admin_1',
      isAppAdmin: true,
      planId: plan.id,
      name: plan.name,
      priceMnt: 15000,
      maxChildren: 6,
      maxGuardians: 4,
      isActive: true,
    });
    const inv = await adapter.createSubscriptionInvoice({
      actorId: owner.userId,
      planId: plan.id,
      idempotencyKey: 'inv_t59',
    });

    const rawPayload = JSON.stringify({
      event_id: 'evt_t59_ok',
      invoice_ref: inv.providerInvoiceRef,
      payment_ref: 'pay_t59_ok',
      amount_mnt: 15000,
    });
    const signature = computeDeterministicSandboxSignature(
      rawPayload,
      DEMO_SANDBOX_WEBHOOK_KEY,
    );

    const res = await adapter.processSandboxQPayWebhook({
      providerEventId: 'evt_t59_ok',
      providerInvoiceRef: inv.providerInvoiceRef,
      providerPaymentRef: 'pay_t59_ok',
      amountMnt: 15000,
      signature,
      rawPayload,
    });

    expect(res.status).toBe('processed');
    const after = await adapter.getSnapshot();
    expect(after.subscription.status).toBe('active');
    expect(after.subscription.currentPeriodEnd).toBeTruthy();
    expect(after.subscriptionInvoices[0].status).toBe('paid');
    expect(after.subscriptionPayments).toHaveLength(1);
    expect(after.subscriptionPayments[0].amountMnt).toBe(15000);
  });

  it('Тест 60: qpay-webhook буруу гарын үсэгтэй хүсэлтийг татгалзаж signatureValid=false гэж бүртгэнэ', async () => {
    const adapter = createFreshAdapter('t60');
    const snap = await adapter.getSnapshot();
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const plan = snap.subscriptionPlans[0];

    await adapter.adminUpdateSubscriptionPlan({
      actorId: 'app_admin_1',
      isAppAdmin: true,
      planId: plan.id,
      name: plan.name,
      priceMnt: 15000,
      maxChildren: 6,
      maxGuardians: 4,
      isActive: true,
    });
    await adapter.setDemoSubscriptionStatus('expired');
    const inv = await adapter.createSubscriptionInvoice({
      actorId: owner.userId,
      planId: plan.id,
      idempotencyKey: 'inv_t60',
    });

    const res = await adapter.processSandboxQPayWebhook({
      providerEventId: 'evt_t60_bad_sig',
      providerInvoiceRef: inv.providerInvoiceRef,
      providerPaymentRef: 'pay_t60_bad',
      amountMnt: 15000,
      signature: 'sbx_forged_signature',
    });

    expect(res.status).toBe('rejected');
    expect(res.errorCode).toBe('INVALID_SIGNATURE');
    const after = await adapter.getSnapshot();
    expect(after.subscription.status).toBe('expired');
    expect(after.subscriptionInvoices[0].status).toBe('pending');
    expect(after.webhookEvents[0].signatureValid).toBe(false);
    expect(after.webhookEvents[0].errorCode).toBe('INVALID_SIGNATURE');
  });

  it('Тест 61: qpay-webhook ижил providerEventId давхар ирэхэд idempotent ажиллаж давхар төлбөр үүсгэхгүй', async () => {
    const adapter = createFreshAdapter('t61');
    const snap = await adapter.getSnapshot();
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const plan = snap.subscriptionPlans[0];

    await adapter.adminUpdateSubscriptionPlan({
      actorId: 'app_admin_1',
      isAppAdmin: true,
      planId: plan.id,
      name: plan.name,
      priceMnt: 10000,
      maxChildren: 6,
      maxGuardians: 4,
      isActive: true,
    });
    const inv = await adapter.createSubscriptionInvoice({
      actorId: owner.userId,
      planId: plan.id,
      idempotencyKey: 'inv_t61',
    });

    const rawPayload = JSON.stringify({
      event_id: 'evt_t61_dup',
      invoice_ref: inv.providerInvoiceRef,
      payment_ref: 'pay_t61',
      amount_mnt: 10000,
    });
    const signature = computeDeterministicSandboxSignature(
      rawPayload,
      DEMO_SANDBOX_WEBHOOK_KEY,
    );

    const first = await adapter.processSandboxQPayWebhook({
      providerEventId: 'evt_t61_dup',
      providerInvoiceRef: inv.providerInvoiceRef,
      providerPaymentRef: 'pay_t61',
      amountMnt: 10000,
      signature,
      rawPayload,
    });
    const periodEndAfterFirst = (await adapter.getSnapshot()).subscription
      .currentPeriodEnd;

    const second = await adapter.processSandboxQPayWebhook({
      providerEventId: 'evt_t61_dup',
      providerInvoiceRef: inv.providerInvoiceRef,
      providerPaymentRef: 'pay_t61',
      amountMnt: 10000,
      signature,
      rawPayload,
    });

    expect(first.status).toBe('processed');
    expect(second.status).toBe('duplicate');
    const after = await adapter.getSnapshot();
    expect(after.subscriptionPayments).toHaveLength(1);
    expect(after.subscription.currentPeriodEnd).toBe(periodEndAfterFirst);
  });

  it('Тест 62: qpay-webhook дүн зөрсөн (amountMnt !== invoice.amountMnt) үед төлбөрийг хаана', async () => {
    const adapter = createFreshAdapter('t62');
    const snap = await adapter.getSnapshot();
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const plan = snap.subscriptionPlans[0];

    await adapter.adminUpdateSubscriptionPlan({
      actorId: 'app_admin_1',
      isAppAdmin: true,
      planId: plan.id,
      name: plan.name,
      priceMnt: 18000,
      maxChildren: 6,
      maxGuardians: 4,
      isActive: true,
    });
    await adapter.setDemoSubscriptionStatus('expired');
    const inv = await adapter.createSubscriptionInvoice({
      actorId: owner.userId,
      planId: plan.id,
      idempotencyKey: 'inv_t62',
    });

    const rawPayload = JSON.stringify({
      event_id: 'evt_t62_wrong_amt',
      invoice_ref: inv.providerInvoiceRef,
      payment_ref: 'pay_t62_wrong',
      amount_mnt: 100,
    });
    const signature = computeDeterministicSandboxSignature(
      rawPayload,
      DEMO_SANDBOX_WEBHOOK_KEY,
    );

    const res = await adapter.processSandboxQPayWebhook({
      providerEventId: 'evt_t62_wrong_amt',
      providerInvoiceRef: inv.providerInvoiceRef,
      providerPaymentRef: 'pay_t62_wrong',
      amountMnt: 100,
      signature,
      rawPayload,
    });

    expect(res.status).toBe('rejected');
    expect(res.errorCode).toBe('AMOUNT_MISMATCH');
    const after = await adapter.getSnapshot();
    expect(after.subscription.status).toBe('expired');
    expect(after.subscriptionPayments).toHaveLength(0);
  });

  it('Тест 63: Эрхийн бүх төлөв (trialing, active, past_due уучлал, expired, cancelled, suspended) зөв тооцоологдоно', () => {
    const now = new Date('2026-12-10T06:00:00Z');
    const base = {
      id: 'sub_1',
      familyId: 'fam_1',
      planId: 'plan_family_monthly',
      trialStartedAt: addDaysIso(now.toISOString(), -2),
      trialEndsAt: addDaysIso(now.toISOString(), 5),
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      provider: 'qpay_sandbox',
    };

    // 1. trialing (хүчинтэй)
    const eTrial = evaluateSubscriptionEntitlement(
      { ...base, status: 'trialing' },
      now,
    );
    expect(eTrial.isReadOnly).toBe(false);
    expect(eTrial.effectiveStatus).toBe('trialing');

    // 2. trialing (дууссан -> expired + read-only)
    const eTrialExpired = evaluateSubscriptionEntitlement(
      { ...base, status: 'trialing', trialEndsAt: addDaysIso(now.toISOString(), -1) },
      now,
    );
    expect(eTrialExpired.isReadOnly).toBe(true);
    expect(eTrialExpired.effectiveStatus).toBe('expired');

    // 3. past_due (3 хоногийн уучлалын дотор -> бичих нээлттэй + анхааруулга)
    const eGrace = evaluateSubscriptionEntitlement(
      {
        ...base,
        status: 'past_due',
        currentPeriodEnd: addDaysIso(now.toISOString(), -1),
      },
      now,
    );
    expect(eGrace.isReadOnly).toBe(false);
    expect(eGrace.isPastDueGrace).toBe(true);
    expect(eGrace.graceDaysRemaining).toBe(2);

    // 4. past_due (3 хоног өнгөрсөн -> expired + read-only)
    const ePastGrace = evaluateSubscriptionEntitlement(
      {
        ...base,
        status: 'past_due',
        currentPeriodEnd: addDaysIso(now.toISOString(), -4),
      },
      now,
    );
    expect(ePastGrace.isReadOnly).toBe(true);
    expect(ePastGrace.effectiveStatus).toBe('expired');

    // 5. cancelled (хугацаа дууссан -> read-only)
    const eCancelled = evaluateSubscriptionEntitlement(
      {
        ...base,
        status: 'cancelled',
        currentPeriodEnd: addDaysIso(now.toISOString(), -1),
      },
      now,
    );
    expect(eCancelled.isReadOnly).toBe(true);

    // 6. suspended -> read-only
    const eSuspended = evaluateSubscriptionEntitlement(
      { ...base, status: 'suspended' },
      now,
    );
    expect(eSuspended.isReadOnly).toBe(true);
    expect(eSuspended.canConfirmExistingPayouts).toBe(true);
  });

  it('Тест 64: «Зөвхөн унших горим» үед шинэ даалгавар/илгээлт/хүсэл хаагдаж, өмнөх мөнгө хүлээн авах ба түүх унших нээлттэй үлдэнэ', async () => {
    const adapter = createFreshAdapter('t64');
    await adapter.setDemoSubscriptionStatus('expired');
    const snap = await adapter.getSnapshot();
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const child1 = snap.children[0];
    const child2 = snap.children[1];

    // Бичих үйлдлүүд хаагдана
    await expect(
      adapter.createTask({
        actorId: owner.userId,
        title: 'Шинэ даалгавар',
        description: 'Тайлбар',
        icon: '🧹',
        category: 'chore',
        recurrence: 'daily',
        requiresPhoto: false,
        points: 2,
        assignedChildIds: [child1.id],
      }),
    ).rejects.toThrow(/зөвхөн унших горим/i);

    await expect(
      adapter.createWish({
        childId: child1.id,
        title: 'Шинэ хүсэл',
        description: 'Тайлбар',
      }),
    ).rejects.toThrow(/зөвхөн унших горим/i);

    // Харин өмнө нь өгөгдсөн (paid) мөнгө авах хүсэлтийг хүүхэд хүлээн авснаа батлах НЭЭЛТТЭЙ!
    const paidReq = snap.cashRequests.find(
      (r) => r.childId === child2.id && r.status === 'paid',
    )!;
    const confirmed = await adapter.confirmCashReceived(child2.id, paidReq.id);
    expect(confirmed.status).toBe('received');

    // Түүх ба хэтэвч унших хэвийн ажиллана
    const wallet = await adapter.getChildWalletSummary(child1.id);
    expect(wallet.balance).toBeGreaterThanOrEqual(0);
  });

  it('Тест 65: Хүүхдийн дэлгэц ба ChildShell-д захиалга, үнэ, QPay, төлбөрийн мэдээлэл ба товч харагдахгүй', () => {
    const childDir = join(process.cwd(), 'src/components/child');
    const childFiles = readdirSync(childDir)
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => join(childDir, f));
    childFiles.push(join(process.cwd(), 'src/layouts/ChildShell.tsx'));

    const forbiddenPatterns = [
      /ParentBillingScreen/,
      /ParentAdminScreen/,
      /createSubscriptionInvoice/,
      /qpay/i,
      /багц сунгах/i,
      /захиалгын төлбөр/i,
      /кьюпэй/i,
    ];

    for (const filePath of childFiles) {
      const content = readFileSync(filePath, 'utf8');
      for (const pat of forbiddenPatterns) {
        expect(content, `${filePath} matched forbidden billing pattern ${pat}`).not.toMatch(
          pat,
        );
      }
    }

    // ReadOnlyBanner-ийн хүүхдийн текстэд үнэ/төлбөр/захиалга байхгүй
    expect(mn.billing.childReadOnlyNoticeTitle).not.toMatch(/төлбөр|захиалга|багц|үнэ/i);
    expect(mn.billing.childReadOnlyNoticeBody).not.toMatch(/төлбөр|захиалга|багц|үнэ/i);
  });

  it('Тест 66: Энгийн эзэмшигч админ үйлдэл хийх боломжгүй; Апп Админ шалтгаантайгаар сунгаж, түдгэлзүүлж аудитад үлдээнэ', async () => {
    const adapter = createFreshAdapter('t66');
    const snap = await adapter.getSnapshot();
    const owner = snap.members.find((m) => m.role === 'owner')!;
    const plan = snap.subscriptionPlans[0];

    // Энгийн эзэмшигч (isAppAdmin=false) үнэ өөрчлөх ба өөрийн эрхээ сунгах боломжгүй
    await expect(
      adapter.adminUpdateSubscriptionPlan({
        actorId: owner.userId,
        isAppAdmin: false,
        planId: plan.id,
        name: plan.name,
        priceMnt: 1,
        maxChildren: 99,
        maxGuardians: 99,
        isActive: true,
      }),
    ).rejects.toThrow(/админ/i);

    await expect(
      adapter.adminManageFamilySubscription({
        actorId: owner.userId,
        isAppAdmin: false,
        action: 'extend_month',
        reason: 'Өөртөө сунгах оролдлого',
      }),
    ).rejects.toThrow(/админ/i);

    // Апп админ ч шалтгаан хоосон бол хийхгүй
    await expect(
      adapter.adminManageFamilySubscription({
        actorId: 'app_admin_1',
        isAppAdmin: true,
        action: 'suspend',
        reason: '   ',
      }),
    ).rejects.toThrow(/шалтгаан/i);

    // Апп админ шалтгаантайгаар түдгэлзүүлэх -> suspended
    const suspended = await adapter.adminManageFamilySubscription({
      actorId: 'app_admin_1',
      isAppAdmin: true,
      action: 'suspend',
      reason: 'Давтан туршилтын зөрчил шалгаж байна',
    });
    expect(suspended.status).toBe('suspended');

    // Апп админ 14 хоног олгох -> active + audit log
    const granted = await adapter.adminManageFamilySubscription({
      actorId: 'app_admin_1',
      isAppAdmin: true,
      action: 'grant_days',
      days: 14,
      reason: 'Хэрэглэгчийн хүсэлтээр 14 хоног нөхөн олгов',
    });
    expect(granted.status).toBe('active');
    const after = await adapter.getSnapshot();
    expect(after.auditLogs[0].action).toBe('admin_grant_days');
    expect(after.subscriptionEvents[0].reason).toContain('14 хоног');
  });

  it('Тест 67: Хуулийн 3 баримт бичиг, 0007 SQL migration ба qpay-webhook аюулгүй байдлын шаардлага хангасан', () => {
    // 1. Хуулийн 3 хуудас бүрэн агуулгатай
    expect(mn.legal.termsSections.length).toBeGreaterThanOrEqual(3);
    expect(mn.legal.privacySections.length).toBeGreaterThanOrEqual(3);
    expect(mn.legal.billingSections.length).toBeGreaterThanOrEqual(3);

    // Нууцлалд хүүхдийн зураг, байршил цэвэрлэх, 90 хоног хадгалах тусгагдсан
    const privacyText = mn.legal.privacySections.map((s) => s.body).join(' ');
    expect(privacyText).toMatch(/байршил/i);
    expect(privacyText).toMatch(/90 хоног/);

    // Төлбөрийн бодлогод хүүхдийн хэтэвч рүү мөнгө шилжүүлэхгүй гэдэг нь тодорхой
    const billingText = mn.legal.billingSections.map((s) => s.body).join(' ');
    expect(billingText).toMatch(/шилжүүлэхгүй/);

    // 2. SQL migration 0007: webhook RPC зөвхөн service_role, admin RPC is_app_admin шалгана
    const sql = readFileSync(
      join(
        process.cwd(),
        'supabase/migrations/202612100007_billing_admin_and_entitlements.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.process_qpay_webhook_payment');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.process_qpay_webhook_payment');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.process_qpay_webhook_payment');
    expect(sql).toContain('TO service_role');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.is_app_admin()');
    expect(sql).toContain('AMOUNT_MISMATCH');
    expect(sql).toContain('INVALID_SIGNATURE');
    expect(sql).toContain('FOR UPDATE');

    // 3. qpay-webhook Edge Function: HMAC-SHA256 + constantTimeEqual + env secret
    const webhookCode = readFileSync(
      join(process.cwd(), 'supabase/functions/qpay-webhook/index.ts'),
      'utf8',
    );
    expect(webhookCode).toContain("Deno.env.get('QPAY_WEBHOOK_SECRET')");
    expect(webhookCode).toContain('verifyHmacSha256');
    expect(webhookCode).toContain('constantTimeEqual');
    expect(webhookCode).toContain("process_qpay_webhook_payment");
    expect(webhookCode).not.toContain('Access-Control-Allow-Origin: *');
  });
});
