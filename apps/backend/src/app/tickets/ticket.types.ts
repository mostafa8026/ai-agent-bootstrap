export type TicketState =
  | 'open'
  | 'in_progress'
  | 'answered'
  | 'answered_back_by_user'
  | 'closed';

export type TicketMessageSender = 'user' | 'admin';

export type OutboundMessageState = 'init' | 'ready' | 'in_progress' | 'sent' | 'error';

export type InlineButton = {
  text: string;
  url?: string;
  callbackData?: string;
};
