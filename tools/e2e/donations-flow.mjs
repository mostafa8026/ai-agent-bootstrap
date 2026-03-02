const logFlow = (title, expectation) =>
  console.log(`[Donations Flow] ${title} — ${expectation}`);
const logMetric = (label, value) =>
  console.log(`[Donations Flow] ${label}: ${value}`);

export async function runDonationsFlow({
  backendBase,
  joinUrl,
  fetchJson,
  requestJson,
  authFetchJson,
  assert,
}, user) {
  const authed = authFetchJson ?? fetchJson;
  logFlow('Seed options', 'Replace donation options with two active choices');
  const options = await authed(joinUrl(backendBase, '/donations/options'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      options: [
        {
          title: { en: '☕ Test Coffee', fa: '☕ قهوه تست' },
          emoji: '☕',
          amountToman: 75000,
          amountUsd: 3,
          sortOrder: 0,
        },
        {
          title: { en: '🎁 Test Gift', fa: '🎁 هدیه تست' },
          emoji: '🎁',
          amountToman: 120000,
          amountUsd: 7,
          sortOrder: 1,
        },
        {
          title: { en: '🥤 Test Treat', fa: '🥤 پذیرایی تست' },
          emoji: '🥤',
          amountToman: 200000,
          amountUsd: 10,
          sortOrder: 2,
        },
      ],
    }),
  });
  assert(options.length >= 3, 'Donation options were not saved');
  logMetric('Options saved', options.length);

  logFlow('List options', 'Active options should match the saved list');
  const listed = await authed(joinUrl(backendBase, '/donations/options'));
  assert(listed.length >= options.length, 'Options list did not return saved options');
  logMetric('Options active', listed.length);

  logFlow('Stats', 'Donation stats should return per-currency totals');
  const stats = await authed(joinUrl(backendBase, '/donations/stats'));
  assert(stats.toman && stats.usd, 'Donation stats missing currencies');

  const telegramId =
    user?.telegramId ?? Math.floor(400000 + Math.random() * 500000);

  if (!user) {
    logFlow('Bootstrap user', 'Create user for donation flows');
    await fetchJson(joinUrl(backendBase, '/users/start'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telegramId,
        username: `donor_${telegramId}`,
        firstName: 'Donor',
        languageCode: 'en',
        donationCurrency: 'usd',
      }),
    });
  }

  const tomanOptions = listed.filter((opt) => opt.amountToman > 0);
  const usdOptions = listed.filter((opt) => opt.amountUsd > 0);
  const tomanOption = tomanOptions[0] ?? listed[0];
  const usdOption = usdOptions[0] ?? listed[0];
  const altTomanOption = tomanOptions[1] ?? tomanOption;

  logFlow('Start toman donation', 'Expect pending zarinpal transaction with gateway url');
  const tomanDonation = await fetchJson(joinUrl(backendBase, '/donations'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      optionId: tomanOption.id,
      currency: 'toman',
    }),
  });
  assert(tomanDonation.provider === 'zarinpal', 'Toman donation should use zarinpal');
  assert(tomanDonation.status === 'pending', 'Toman donation should start pending');
  assert(tomanDonation.gatewayUrl, 'Toman donation missing gatewayUrl');

  logFlow('Start second toman donation', 'Use alternate option to simulate multiple payments');
  const tomanDonation2 = await fetchJson(joinUrl(backendBase, '/donations'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      optionId: altTomanOption.id,
      currency: 'toman',
    }),
  });
  assert(tomanDonation2.provider === 'zarinpal', 'Second toman donation should use zarinpal');

  logFlow('Zarinpal callback', 'Simulate gateway return to move donation out of pending');
  const verified = await requestJson(
    joinUrl(
      backendBase,
      `/donations/zarinpal/callback?Authority=${encodeURIComponent(
        tomanDonation.reference,
      )}&Status=OK`,
    ),
  );
  assert(verified.ok, 'Zarinpal callback did not return ok');
  if (typeof verified.body === 'string') {
    assert(verified.body.length > 0, 'Zarinpal callback returned empty body');
  }

  logFlow('Start tether donation', 'Expect pending tether transaction with wallet metadata');
  const tetherDonation = await fetchJson(joinUrl(backendBase, '/donations'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      optionId: usdOption.id,
      currency: 'usd',
    }),
  });
  assert(tetherDonation.provider === 'tether', 'USD donation should use tether');
  assert(tetherDonation.status === 'pending', 'Tether donation should start pending');
  assert(tetherDonation.metadata?.walletAddress, 'Tether donation missing wallet address');

  logFlow('Start second tether donation', 'Another tether transaction for variety');
  const tetherDonation2 = await fetchJson(joinUrl(backendBase, '/donations'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      optionId: usdOption.id,
      currency: 'usd',
    }),
  });
  assert(tetherDonation2.provider === 'tether', 'Second USD donation should use tether');

  logFlow('Submit tether hash', 'Mark tether transaction with fake hash and accept any status');
  const tetherResult = await fetchJson(
    joinUrl(backendBase, `/donations/${tetherDonation.id}/tether`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ txHash: '0xdeadbeef', network: 'TRON' }),
    },
  );
  assert(
    ['pending', 'completed', 'failed'].includes(tetherResult.transaction.status),
    'Unexpected tether donation status after submit',
  );

  logFlow('User summary', 'Donation summary should return totals for user');
  const summary = await fetchJson(
    joinUrl(backendBase, `/donations/user/${telegramId}/summary`),
  );
  assert(summary?.totals, 'Donation summary totals missing');
  assert(
    typeof summary.totals.toman === 'number' && typeof summary.totals.usd === 'number',
    'Donation summary totals are not numeric',
  );
  logMetric('Totals toman', summary.totals.toman);
  logMetric('Totals usd', summary.totals.usd);

  logFlow('List donations', 'Filter by userId should include created donations');
  const list = await authed(
    joinUrl(backendBase, `/donations?userId=${tetherDonation.userId}`),
  );
  assert(list.total >= 4, 'Donations list missing expected entries');
  logMetric('Donations total for user', list.total);
  assert(
    list.data.some((d) => d.id === tetherDonation.id) &&
      list.data.some((d) => d.id === tetherDonation2.id) &&
      list.data.some((d) => d.id === tomanDonation.id) &&
      list.data.some((d) => d.id === tomanDonation2.id),
    'Donations list did not include all transactions',
  );

  logFlow('Top donors', 'Endpoint should respond (may be empty if none completed)');
  const top = await authed(joinUrl(backendBase, '/donations/top'));
  assert(Array.isArray(top), 'Top donors response is not an array');
  logMetric('Top donors count', top.length);

  return { donorTelegramId: telegramId };
}
