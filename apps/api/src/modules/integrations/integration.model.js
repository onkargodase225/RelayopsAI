import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100, unique: true },
  type: { type: String, enum: ['REST API'], default: 'REST API' },
  destinationUrl: { type: String, required: true, maxlength: 2048 },
  status: { type: String, enum: ['Active', 'Disabled'], default: 'Active' },
}, { timestamps: true, versionKey: false });

export const Integration = mongoose.model('Integration', schema);
