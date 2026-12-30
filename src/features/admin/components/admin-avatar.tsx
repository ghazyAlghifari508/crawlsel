import { Avatar, type AvatarSize } from "~/components/ui/knowns/avatar";
import { adminAccountInitials } from "./admin-format";

export function AdminAvatar({
  name,
  email,
  image,
  size = "md",
}: {
  name: string;
  email: string;
  image?: string | null;
  size?: AvatarSize;
}) {
  const label = name.trim() || email;
  return (
    <Avatar
      label={label}
      initials={adminAccountInitials(name, email)}
      src={image ?? undefined}
      size={size}
      shape="circle"
      decorative
      loading="lazy"
      className="admin-avatar"
    />
  );
}
