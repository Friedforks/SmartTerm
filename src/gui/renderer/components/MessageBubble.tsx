// Message bubble. "assistant" + "system" render markdown via marked+DOMPurify;
// "user" renders plain text inside a chip so command-looking text doesn't get
// markdown-ified.
import { tokens, mergeClasses } from "@fluentui/react-components";
import { renderMarkdownToSafeHtml } from "../markdown";

type Role = "user" | "assistant" | "system";

interface Props {
  role: Role;
  text: string;
  markdown?: boolean;
}

export function MessageBubble({ role, text, markdown }: Props) {
  const roleStyles = roleStyleFor(role);
  if (markdown) {
    return (
      <div
        className={mergeClasses("message", role)}
        style={{ ...roleStyles, ...bubbleStyle }}
        dangerouslySetInnerHTML={{ __html: renderMarkdownToSafeHtml(text) }}
      />
    );
  }
  return (
    <div
      className={mergeClasses("message", role)}
      style={{ ...roleStyles, ...bubbleStyle, whiteSpace: "pre-wrap" }}
    >
      {text}
    </div>
  );
}

const bubbleStyle: React.CSSProperties = {
  padding: "8px 12px",
  borderRadius: tokens.borderRadiusMedium,
  fontSize: 13,
  lineHeight: 1.5,
  marginBottom: 8,
  maxWidth: "100%",
  minWidth: 0,
  overflowX: "hidden",
  overflowWrap: "anywhere",
  wordBreak: "break-word",
};

function roleStyleFor(role: Role): React.CSSProperties {
  if (role === "user") {
    return {
      background: tokens.colorBrandBackground2,
      color: tokens.colorNeutralForeground1,
      alignSelf: "flex-end",
      marginLeft: "auto",
    };
  }
  if (role === "system") {
    return {
      background: tokens.colorNeutralBackground3,
      color: tokens.colorNeutralForeground2,
      border: `1px solid ${tokens.colorNeutralStroke2}`,
      fontStyle: "italic",
    };
  }
  return {
    background: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  };
}
