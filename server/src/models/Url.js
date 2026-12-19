const mongoose = require('mongoose');
const { isValidHttpUrl } = require('../utils/urlHelpers');

const clickEventSchema = new mongoose.Schema(
  {
    timestamp: {
      type: Date,
      default: Date.now,
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 512,
    },
    referrer: {
      type: String,
      default: 'direct',
      maxlength: 512,
    },
  },
  { _id: false }
);

const urlSchema = new mongoose.Schema(
  {
    ownerId: {
      type: String,
      required: [true, 'Owner ID is required.'],
      index: true,
      select: false,
    },
    originalUrl: {
      type: String,
      required: [true, 'Original URL is required.'],
      trim: true,
      validate: {
        validator: (value) => isValidHttpUrl(value),
        message: 'Original URL must be a valid http:// or https:// URL.',
      },
    },
    shortCode: {
      type: String,
      required: [true, 'Short code is required.'],
      unique: true,
      index: true,
      trim: true,
    },
    isCustomAlias: {
      type: Boolean,
      default: false,
    },
    clicks: {
      type: Number,
      default: 0,
      index: true,
    },
    clickHistory: {
      type: [clickEventSchema],
      default: [],
    },
    expiresAt: {
      type: Date,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.ownerId;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.ownerId;
        return ret;
      },
    },
  }
);

urlSchema.index({ ownerId: 1, createdAt: -1 });

module.exports = mongoose.model('Url', urlSchema);
