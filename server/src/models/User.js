import mongoose from 'mongoose';

export const USER_ROLES = ['ADMIN', 'EDITOR'];
export const AVAILABILITY_STATUSES = ['AVAILABLE', 'BUSY', 'OFFLINE'];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    username: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    password_hash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      required: true,
      default: 'EDITOR',
      index: true,
    },
    avatar: {
      type: String,
      default: '',
    },
    specialty: {
      type: String,
      default: 'Video Editing',
      trim: true,
      maxlength: 120,
    },
    bio: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    is_active: {
      type: Boolean,
      default: true,
      index: true,
    },
    availability_status: {
      type: String,
      enum: AVAILABILITY_STATUSES,
      default: 'AVAILABLE',
      index: true,
    },
    last_login_at: {
      type: Date,
      default: null,
    },
    last_login_device: {
      type: String,
      default: '',
    },
    reset_requested_at: {
      type: Date,
      default: null,
    },
    token_version: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret.password_hash;
        delete ret.__v;
        return ret;
      },
    },
    toObject: { virtuals: true },
  }
);

export const User = mongoose.model('User', userSchema);
