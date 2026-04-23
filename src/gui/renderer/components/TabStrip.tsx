// Row of terminal tabs. Uses Fluent TabList underneath, with a per-tab close
// "x" rendered as a transparent Button inside the tab label.
import { TabList, Tab, Button } from "@fluentui/react-components";
import { Dismiss12Regular, ArrowRight16Regular } from "@fluentui/react-icons";
import type { TabSummary } from "../bridge";
import { aiterm } from "../bridge";

interface Props {
  tabs: TabSummary[];
  activeId: string | null;
}

export function TabStrip({ tabs, activeId }: Props) {
  if (tabs.length === 0) {
    return <div className="tab-bar" />;
  }

  return (
    <TabList
      selectedValue={activeId ?? undefined}
      onTabSelect={(_, data) => {
        if (typeof data.value === "string") {
          void aiterm.activateTab(data.value);
        }
      }}
      size="small"
      className="tab-bar"
    >
      {tabs.map((tab) => (
        <Tab key={tab.id} value={tab.id} className={`tab ${tab.closed ? "closed" : ""}`}>
          <span className="tab-label">
            {tab.kind === "ssh" ? <ArrowRight16Regular style={{ verticalAlign: "-3px", marginRight: 4 }} /> : null}
            {tab.title}
            {tab.closed ? " (closed)" : ""}
          </span>
          <Button
            appearance="subtle"
            size="small"
            icon={<Dismiss12Regular />}
            aria-label={`Close ${tab.title}`}
            onClick={(event) => {
              event.stopPropagation();
              void aiterm.closeTab(tab.id);
            }}
            style={{ minWidth: 20, padding: 0, marginLeft: 6 }}
          />
        </Tab>
      ))}
    </TabList>
  );
}
