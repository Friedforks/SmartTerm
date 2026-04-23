// Fluent Menu for creating a new terminal tab. Lists SSH profiles the user has
// saved alongside the "Local shell" default, plus a jump to Settings → SSH.
import {
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MenuDivider,
  Button,
  Tooltip,
} from "@fluentui/react-components";
import { Add24Regular } from "@fluentui/react-icons";
import { aiterm, type SshProfile } from "../bridge";

interface Props {
  profiles: SshProfile[];
  onOpenSshSettings: () => void;
}

export function NewTabMenu({ profiles, onOpenSshSettings }: Props) {
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Tooltip content="New tab" relationship="label">
          <Button
            appearance="subtle"
            size="small"
            icon={<Add24Regular />}
            aria-label="New tab"
          />
        </Tooltip>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          <MenuItem
            onClick={() => {
              void aiterm.createTab({ kind: "local" });
            }}
          >
            Local shell
          </MenuItem>
          {profiles.length > 0 ? <MenuDivider /> : null}
          {profiles.map((profile) => (
            <MenuItem
              key={profile.id}
              onClick={() => {
                void aiterm.createTab({ kind: "ssh", profileId: profile.id });
              }}
            >
              SSH: {profile.name}
            </MenuItem>
          ))}
          <MenuDivider />
          <MenuItem onClick={onOpenSshSettings}>Manage SSH profiles…</MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
