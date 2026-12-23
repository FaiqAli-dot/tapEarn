import TelegramBot from 'node-telegram-bot-api';
import {
  confirmStarsPayment,
  reviewStarsPreCheckout
} from '../services/starsPaymentService.js';

let botInstance = null;

const DEFAULT_MINI_APP_URL = 'https://faiqali-dot.github.io/tapEarn';

function getFrontendBaseUrl() {
  return (process.env.FRONTEND_URL || DEFAULT_MINI_APP_URL).replace(/\/$/, '');
}

function buildMiniAppUrl(startParam) {
  const base = getFrontendBaseUrl();
  if (!base) return null;
  if (startParam) {
    const sep = base.includes('?') ? '&' : '?';
    // Frontend reads ?start= / ?tgWebAppStartParam=; also used if initData has no start_param
    return `${base}${sep}start=${encodeURIComponent(startParam)}`;
  }
  return base;
}

function buildLegalUrl(path) {
  const base = getFrontendBaseUrl();
  if (!base) return null;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function welcomeText(startParam) {
  const lines = [
    'Welcome to YORZA!',
    '',
    'Tap to earn closed-loop YP, invite friends, and climb the leaderboard.',
    '',
    'Open the Mini App below to start.'
  ];
  if (startParam) {
    lines.splice(3, 0, `Referral code detected: ${startParam.replace(/^ref_/, '')}`);
    lines.splice(4, 0, '');
  }
  return lines.join('\n');
}

/**
 * Start Telegram bot polling for commands and Stars payment updates.
 * No-ops if TELEGRAM_BOT_TOKEN is missing (so API can still run in local mode).
 */
export function startTelegramBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || token === 'your_bot_token_here') {
    console.warn('⚠️  Telegram bot not started: TELEGRAM_BOT_TOKEN is not set');
    return null;
  }

  // Only one process can poll a bot token. Keep local API from fighting Render.
  const pollingOptIn = process.env.TELEGRAM_BOT_POLLING === 'true';
  const pollingOptOut = process.env.TELEGRAM_BOT_POLLING === 'false';
  const shouldPoll =
    pollingOptIn || (process.env.NODE_ENV === 'production' && !pollingOptOut);
  if (!shouldPoll) {
    console.warn(
      '⚠️  Telegram bot polling skipped (local). Render should poll instead. Set TELEGRAM_BOT_POLLING=true to enable locally.'
    );
    return null;
  }

  if (botInstance) {
    return botInstance;
  }

  const bot = new TelegramBot(token, { polling: true });
  botInstance = bot;

  bot.onText(/\/start(?:\s+(.+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const startParam = match?.[1]?.trim() || null;
    const miniAppUrl = buildMiniAppUrl(startParam);

    const replyMarkup = miniAppUrl
      ? {
          inline_keyboard: [
            [
              {
                text: 'Open YORZA',
                web_app: { url: miniAppUrl }
              }
            ]
          ]
        }
      : undefined;

    try {
      await bot.sendMessage(chatId, welcomeText(startParam), {
        reply_markup: replyMarkup
      });

      if (!miniAppUrl) {
        await bot.sendMessage(
          chatId,
          'Mini App URL is not configured yet. Set FRONTEND_URL on the server.'
        );
      }
    } catch (error) {
      console.error('Bot /start handler error:', error.message);
    }
  });

  bot.onText(/\/help/, async (msg) => {
    try {
      await bot.sendMessage(
        msg.chat.id,
        [
          'YORZA commands:',
          '/start — open the game',
          '/help — show this message',
          '/paysupport — payment and refund help',
          '/terms — terms of use',
          '/privacy — privacy policy',
          '',
          'Invite friends with your referral link from inside the app.'
        ].join('\n')
      );
    } catch (error) {
      console.error('Bot /help handler error:', error.message);
    }
  });

  bot.onText(/\/paysupport/, async (msg) => {
    try {
      const termsUrl = buildLegalUrl('/terms');
      await bot.sendMessage(
        msg.chat.id,
        [
          'YORZA payment support',
          '',
          'Membership is sold in Telegram Stars (100 Stars / 30 days).',
          'Telegram processes Stars charges; YORZA support cannot reverse a charge without a refund review.',
          '',
          'To request a refund:',
          '1. Reply here with your Telegram user id and approximate purchase time.',
          '2. An admin reviews the request (FEATURE_STARS_REFUND).',
          '3. Approved refunds use Telegram refundStarPayment and revoke remaining days for that charge.',
          '',
          'YP (YORZA Points) are closed-loop in-app score only — not cash and not refundable as Stars.',
          termsUrl ? `Terms: ${termsUrl}` : 'Terms: open /terms in the Mini App.',
          '',
          'Telegram Support cannot help with purchases made in this bot.'
        ].join('\n')
      );
    } catch (error) {
      console.error('Bot /paysupport handler error:', error.message);
    }
  });

  bot.onText(/\/terms/, async (msg) => {
    try {
      const url = buildLegalUrl('/terms');
      await bot.sendMessage(
        msg.chat.id,
        url
          ? `YORZA Terms of Use:\n${url}`
          : 'Terms page is not configured. Set FRONTEND_URL, then open /terms in the Mini App.'
      );
    } catch (error) {
      console.error('Bot /terms handler error:', error.message);
    }
  });

  bot.onText(/\/privacy/, async (msg) => {
    try {
      const url = buildLegalUrl('/privacy');
      await bot.sendMessage(
        msg.chat.id,
        url
          ? `YORZA Privacy Policy:\n${url}`
          : 'Privacy page is not configured. Set FRONTEND_URL, then open /privacy in the Mini App.'
      );
    } catch (error) {
      console.error('Bot /privacy handler error:', error.message);
    }
  });

  bot.on('pre_checkout_query', async (query) => {
    try {
      const review = await reviewStarsPreCheckout(query);
      await bot.answerPreCheckoutQuery(query.id, review.ok, {
        error_message: review.ok ? undefined : review.errorMessage
      });
    } catch (error) {
      console.error('Stars pre-checkout error:', error.message);
      try {
        await bot.answerPreCheckoutQuery(query.id, false, {
          error_message: 'Could not verify this invoice'
        });
      } catch (answerError) {
        console.error('Stars pre-checkout answer failed:', answerError.message);
      }
    }
  });

  bot.on('message', async (msg) => {
    if (!msg.successful_payment) return;
    try {
      await confirmStarsPayment(msg.successful_payment, msg.from?.id);
    } catch (error) {
      console.error('Stars payment confirm error:', error.message);
    }
  });

  bot.on('polling_error', (error) => {
    console.error('Telegram polling error:', error.message);
  });

  console.log('🤖 Telegram bot started (polling)');
  console.log(`🎮 Mini App URL: ${getFrontendBaseUrl()}`);
  return bot;
}

export function stopTelegramBot() {
  if (botInstance) {
    botInstance.stopPolling();
    botInstance = null;
  }
}

export function getBot() {
  return botInstance;
}
