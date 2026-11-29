import {
  confirmStarsPayment,
  createStarsInvoice,
  getStarsInvoice,
  reviewStarsPreCheckout
} from '../services/starsPaymentService.js';

export async function createStarsInvoiceHandler(req, res) {
  try {
    const data = await createStarsInvoice(req.telegramId);
    res.json({ success: true, ...data });
  } catch (error) {
    res.status(error.status || 400).json({ success: false, error: error.message });
  }
}

export async function getStarsInvoiceHandler(req, res) {
  try {
    const data = await getStarsInvoice(req.telegramId, req.params.paymentId);
    if (!data) {
      res.status(404).json({ success: false, error: 'Invoice not found' });
      return;
    }
    res.json({ success: true, ...data });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export { confirmStarsPayment, reviewStarsPreCheckout };
