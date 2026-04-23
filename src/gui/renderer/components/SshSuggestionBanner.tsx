// Inline banner above the terminal stack: offers to save an ad-hoc `ssh ...`
// invocation as a reusable profile. Only rendered when main has pushed a
// suggestion for the current tab and the user hasn't dismissed it yet.
import { MessageBar, MessageBarActions, MessageBarBody, Button } from "@fluentui/react-components";
import type { SshSuggestionPayload } from "../bridge";

interface Props {
  suggestion: SshSuggestionPayload | null;
  onSave: () => void;
  onDismiss: () => void;
}

export function SshSuggestionBanner({ suggestion, onSave, onDismiss }: Props) {
  if (!suggestion) return null;

  const parts: string[] = [];
  parts.push(suggestion.user ? `${suggestion.user}@${suggestion.host}` : suggestion.host);
  if (suggestion.port) parts.push(`port ${suggestion.port}`);
  if (suggestion.identityFile) parts.push(`key ${suggestion.identityFile}`);

  return (
    <MessageBar intent="info" style={{ margin: "0 12px 8px" }}>
      <MessageBarBody>
        Save this SSH connection to your profiles? ({parts.join(" · ")})
      </MessageBarBody>
      <MessageBarActions>
        <Button size="small" appearance="primary" onClick={onSave}>
          Save profile
        </Button>
        <Button size="small" appearance="subtle" onClick={onDismiss}>
          Dismiss
        </Button>
      </MessageBarActions>
    </MessageBar>
  );
}
