import { Link } from "react-router-dom";
import { FaWhatsapp } from "react-icons/fa";

export default function WhatsAppContact({ phone }) {
  if (!phone) return "—";
  return (
    <Link
      to={"/whatsapp-chat?phone=" + encodeURIComponent(phone)}
      onClick={(e) => e.stopPropagation()}
      title="Open WhatsApp conversation"
      className="inline-flex items-center gap-1.5 text-emerald-800 hover:underline"
    >
      <FaWhatsapp size={16} />
      {phone}
    </Link>
  );
}
