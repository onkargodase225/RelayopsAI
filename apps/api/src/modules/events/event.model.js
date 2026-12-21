import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  type: { type: String, required: true },
  integration: { type: String, required: true },
  status: { type: String, enum: ['Delivered', 'Failed', 'Pending'], required: true },
  latency: { type: Number, default: null },
  createdAt: { type: Date, required: true, index: true },
  payload: { type: mongoose.Schema.Types.Mixed, required: true },
}, { versionKey: false });
export const Event = mongoose.model('Event', schema);
