const logFlow = (title, expectation) =>
  console.log(`[Support Flow] ${title} — ${expectation}`);
const logMetric = (label, value) =>
  console.log(`[Support Flow] ${label}: ${value}`);

export async function runSupportTicketFlows({
  backendBase,
  joinUrl,
  fetchJson,
  authFetchJson,
  requestJson,
  toAbsolute,
  toBackendLoopback,
  assert,
}) {
  const authed = authFetchJson ?? fetchJson;
  console.log('Running support/ticket end-to-end flows...');
  const telegramId = Math.floor(100000 + Math.random() * 900000);

  logFlow('User bootstrap', 'Create or update test user via /users/start');
  const user = await fetchJson(joinUrl(backendBase, '/users/start'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      username: `e2e_user_${telegramId}`,
      firstName: 'E2E',
      languageCode: 'en',
    }),
  });
  assert(user?.id, 'User creation failed');

  logFlow('User tickets list (empty)', 'Expect zero tickets for new user');
  const emptyTickets = await fetchJson(
    joinUrl(backendBase, `/tickets/user/${telegramId}`),
  );
  assert(emptyTickets.total === 0, 'Expected no tickets for fresh user');

  logFlow('Ticket creation', 'Create ticket, expect sanitized message and bold kept');
  const initialMessage = 'Need help with **bold** feature <script>alert(1)</script>';
  const createdTicket = await fetchJson(joinUrl(backendBase, '/tickets'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      message: initialMessage,
    }),
  });
  const { publicId, id: ticketId } = createdTicket;
  assert(publicId, 'Ticket missing publicId');
  assert(createdTicket.state === 'open', 'Ticket should start in open state');
  const firstMessage = createdTicket.messages?.[0];
  assert(firstMessage?.sender === 'user', 'First ticket message should belong to user');
  assert(
    !firstMessage?.text?.toLowerCase().includes('script'),
    'Ticket message should be sanitized',
  );
  assert(
    firstMessage?.text?.toLowerCase().includes('<strong>') ||
      firstMessage?.text?.toLowerCase().includes('<b>'),
    'Ticket message should preserve basic formatting',
  );
  console.log(`Created ticket #${publicId} for user ${telegramId}`);

  logFlow('User tickets list (populated)', 'Created ticket should appear');
  const userTickets = await fetchJson(
    joinUrl(backendBase, `/tickets/user/${telegramId}`),
  );
  logMetric('User tickets total (open only)', userTickets.total);
  assert(userTickets.total === 1, 'User ticket list should include created ticket');

  logFlow('Second ticket', 'Create another ticket to increase dataset realism');
  const secondTicket = await fetchJson(joinUrl(backendBase, '/tickets'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      message: 'Secondary issue regarding billing',
    }),
  });
  assert(secondTicket?.publicId, 'Second ticket creation failed');

  logFlow('Ticket detail (owner)', 'Owner should see ticket messages');
  const ticketDetail = await fetchJson(
    joinUrl(backendBase, `/tickets/${publicId}?telegramId=${telegramId}`),
  );
  assert(ticketDetail.messages?.length >= 1, 'Ticket detail should include messages');

  logFlow('Ticket detail (foreign user)', 'Other users should get 404');
  const forbiddenDetail = await requestJson(
    joinUrl(backendBase, `/tickets/${publicId}?telegramId=${telegramId + 1}`),
  );
  assert(
    forbiddenDetail.status === 404,
    'Ticket detail should not be readable by other users',
  );

  logFlow('Admin lists/search', 'Admin list/search should surface the ticket');
  const adminList = await authed(joinUrl(backendBase, '/tickets?take=5'));
  assert(adminList.total >= 1, 'Admin list should surface created ticket');
  const adminSearch = await authed(
    joinUrl(backendBase, `/tickets?search=${publicId}`),
  );
  logMetric('Admin tickets total', adminList.total);
  assert(
    adminSearch.data.some((t) => t.publicId === publicId),
    'Search should find ticket by id',
  );

  logFlow('Attachment upload', 'Upload ticket attachment and ensure it is reachable');
  const attachmentForm = new FormData();
  attachmentForm.append(
    'file',
    new Blob([`Attachment for ${publicId}`], { type: 'text/plain' }),
    'note.txt',
  );
  const attachmentUpload = await authed(
    joinUrl(backendBase, `/tickets/${publicId}/attachments`),
    { method: 'POST', body: attachmentForm },
  );
  assert(attachmentUpload.url, 'Attachment upload did not return url');
  const attachmentUrl = toAbsolute(String(attachmentUpload.url));
  const attachmentUrlForBackend = toBackendLoopback(String(attachmentUpload.url));
  const attachmentResponse = await fetch(attachmentUrl);
  assert(attachmentResponse.ok, 'Uploaded attachment is not accessible');

  logFlow('State update', 'Normalize in-the-progress to in_progress and enqueue notice');
  const normalizedState = await authed(
    joinUrl(backendBase, `/tickets/${publicId}/state`),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: 'in-the-progress' }),
    },
  );
  assert(normalizedState.state === 'in_progress', 'State did not normalize to in_progress');

  const outboundForUser = await authed(
    joinUrl(backendBase, `/messages/outbound?userId=${user.id}`),
  );
  logMetric('Outbound ready for user', outboundForUser.data.filter((msg) => msg.state === 'ready').length);
  const readyInProgress = outboundForUser.data.find((msg) => msg.state === 'ready');
  assert(readyInProgress, 'In-progress notification was not enqueued');
  assert(
    readyInProgress.payload.inlineKeyboard?.length,
    'In-progress notification missing inline actions',
  );
  assert(
    readyInProgress.payload.text.includes(publicId),
    'In-progress notification text missing ticket id',
  );

  logFlow('Outbound dequeue error path', 'Pop next outbound and mark as error');
  const nextOutbound = await fetchJson(
    joinUrl(backendBase, '/messages/outbound/next'),
    { method: 'POST' },
  );
  assert(nextOutbound?.id, 'Next outbound did not return a message');
  assert(nextOutbound.state === 'in_progress', 'Next outbound should move to in_progress');
  const erroredOutbound = await fetchJson(
    joinUrl(backendBase, `/messages/outbound/${nextOutbound.id}/error`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Simulated send failure' }),
    },
  );
  assert(erroredOutbound.state === 'error', 'Outbound should be marked as error');

  logFlow('Admin reply', 'Admin responds with link, attachment, and inline button');
  const adminReply = await authed(
    joinUrl(backendBase, `/tickets/${publicId}/respond`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Admin response with link',
        inlineButtons: [[{ text: 'Docs', url: 'https://example.org/docs' }]],
        attachmentUrl: attachmentUrlForBackend,
      }),
    },
  );
  assert(adminReply.state === 'in_progress', 'Admin reply should keep ticket in progress');
  const adminMessage = adminReply.messages?.[0];
  assert(adminMessage?.sender === 'admin', 'Admin reply message not recorded');
  assert(
    adminMessage?.inlineButtons?.[0]?.[0]?.text === 'Docs',
    'Admin inline button missing',
  );

  logFlow('Outbound after admin reply', 'Admin reply should queue outbound with reply shortcut');
  const outboundForTicket = await authed(
    joinUrl(backendBase, `/messages/outbound?ticketId=${ticketId}`),
  );
  logMetric(
    'Outbound ready for ticket',
    outboundForTicket.data.filter((msg) => msg.state === 'ready').length,
  );
  const queuedReply = outboundForTicket.data.find((msg) => msg.state === 'ready');
  assert(queuedReply, 'Admin reply did not queue outbound message');
  const replyShortcut = queuedReply.payload.inlineKeyboard
    ?.flat()
    .find((btn) => btn.callbackData === `ticket:reply:${publicId}`);
  assert(replyShortcut, 'Reply shortcut was not appended to outbound payload');

  logFlow('Outbound sent path', 'Dequeue next outbound, mark sent, and assert ticket answered');
  const nextAfterAdmin = queuedReply;
  const sentOutbound = await fetchJson(
    joinUrl(backendBase, `/messages/outbound/${nextAfterAdmin.id}/sent`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telegramMessageId: 987654 }),
    },
  );
  assert(sentOutbound.state === 'sent', 'Outbound should be marked as sent');
  assert(sentOutbound.telegramMessageId === 987654, 'Sent outbound should echo telegram id');
  const answeredTicket = await fetchJson(
    joinUrl(backendBase, `/tickets/${publicId}?telegramId=${telegramId}`),
  );
  assert(answeredTicket.state === 'answered', 'Ticket should move to answered after admin send');

  logFlow('User follow-up', 'User reply should flip state to answered_back_by_user');
  const userFollowUp = await fetchJson(
    joinUrl(backendBase, `/tickets/${publicId}/messages`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telegramId,
        message: 'User follow-up after admin response',
        attachmentUrl: attachmentUrlForBackend,
      }),
    },
  );
  assert(userFollowUp.publicId === publicId, 'User follow-up did not return ticket');
  const answeredBackTicket = await fetchJson(
    joinUrl(backendBase, `/tickets/${publicId}?telegramId=${telegramId}`),
  );
  assert(
    answeredBackTicket.state === 'answered_back_by_user',
    'Ticket should reflect user follow-up',
  );

  logFlow('Close ticket', 'Closing should hide from open list but appear when includeClosed');
  const closedTicket = await fetchJson(
    joinUrl(backendBase, `/tickets/${publicId}/close`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telegramId }),
    },
  );
  assert(closedTicket.state === 'closed', 'Ticket should close for user');

  const openOnly = await fetchJson(
    joinUrl(backendBase, `/tickets/user/${telegramId}`),
  );
  const includeClosed = await fetchJson(
    joinUrl(backendBase, `/tickets/user/${telegramId}?includeClosed=true`),
  );
  assert(
    openOnly.total < includeClosed.total,
    'Closed ticket should reduce open list count relative to includeClosed',
  );
  const includesClosed = includeClosed.data.some(
    (ticket) => ticket.publicId === publicId && ticket.state === 'closed',
  );
  assert(includesClosed, 'Closed ticket should appear when includeClosed=true');
  logMetric('User tickets total (include closed)', includeClosed.total);

  logFlow('Closed ticket guard', 'Replying to closed ticket should 400');
  const closedReply = await requestJson(
    joinUrl(backendBase, `/tickets/${publicId}/messages`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telegramId, message: 'Should fail' }),
    },
  );
  assert(
    closedReply.status === 400,
    'Replying to a closed ticket should fail with 400',
  );

  logFlow('Outbound drain', 'No ready outbound messages should remain for this ticket');
  const remainingForTicket = await authed(
    joinUrl(backendBase, `/messages/outbound?ticketId=${ticketId}`),
  );
  const remainingReadyForUser = remainingForTicket.data.filter(
    (msg) => msg.state === 'ready' && msg.chatId === user.telegramId,
  );
  assert(
    remainingReadyForUser.length === 0,
    'Outbound queue should be drained for this ticket (user chat)',
  );
}
