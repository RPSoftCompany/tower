import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { hashPassword } from '../../crypto/passwords';
import { memberType } from './dto/create-member.dto';

export type MemberDocument = HydratedDocument<Member>;
@Schema({
  collection: 'member',
  toJSON: {
    // Never sent to anyone
    transform: (_, ret: any) => {
      delete ret.password;
      return ret;
    },
  },
})
export class Member {
  @Prop({ required: true, unique: true, index: true, type: String })
  username: string;

  @Prop()
  password: string;

  @Prop({ required: true, default: true })
  newUser: boolean;

  @Prop({ default: false })
  technicalUser: boolean;

  @Prop({ required: false })
  display: string;

  @Prop({ required: true, enum: ['local', 'ldap', 'openId'] })
  type: string;

  @Prop({ type: [String], required: true })
  groups: string[];

  @Prop()
  blocked: boolean;

  // Full rights. Immutable, so that it cannot be changed with the API
  @Prop({ default: false, immutable: true })
  isAdmin?: boolean;

  // Issuer and subject of the SSO account this member belongs to
  @Prop({ required: false })
  ssoSubject?: string;

  @Prop({ required: false })
  lastInvalidLoginAttemptDate?: Date;

  @Prop({ required: false, default: 0 })
  invalidLoginAttempts?: number;

  @Prop({ required: false, default: false })
  temporaryBlocked?: boolean;
}

const MemberSchema = SchemaFactory.createForClass(Member);

MemberSchema.pre('save', async function () {
  // A password is hashed when it is set, whatever it looks like: a value
  // that looks like a hash is a password too
  if (
    this.type !== 'ldap' &&
    this.isModified('password') &&
    typeof this.password === 'string'
  ) {
    this.password = await hashPassword(this.password);
  }

  // Prevent admin user from any modifications
  if (this.isAdmin) {
    this.type = memberType.LOCAL;
    this.blocked = false;
    this.technicalUser = false;
    this.display = 'admin';
  }
});

export { MemberSchema };
