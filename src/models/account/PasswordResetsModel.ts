import { Schema, model, InferSchemaType } from "mongoose";

const PasswordResetsSchema = new Schema({
  user_id: {
    type: String,
  },
  user_email: {
    type: String,
  },
  reset_code: {
    type: String,
  },
  user_ip: {
    type: String,
  },
  createdAt: { type: Date, default: Date.now },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 15 * 60 * 1000),
    index: { expires: 0 },
  },
});

export type IPasswordResets = InferSchemaType<typeof PasswordResetsSchema>;

const PasswordResetsModel = model<IPasswordResets>(
  "passwordreset",
  PasswordResetsSchema,
);

export default PasswordResetsModel;
