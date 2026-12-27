import { agentIcons } from "@/runtime/agent-icons";
import { useNavigation, type TabIconProps } from "@/runtime/navigation";

import { AGENT_ORDER, agentTitles, type AgentId } from "@/types";

function AgentIcon({ agentId, color, size }: TabIconProps & { agentId: AgentId }) {
  const Icon = agentIcons[agentId];

  return <Icon color={String(color)} size={size} />;
}

const tabOptions = AGENT_ORDER.map((id) => ({
  id,
  title: agentTitles[id],
  tabBarIcon: (props: TabIconProps) => <AgentIcon agentId={id} {...props} />,
}));

export function AppTabs() {
  const { Tabs } = useNavigation();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: "#fff",
          borderTopColor: "#e5e5e5",
        },
        tabBarActiveTintColor: "#000",
        tabBarInactiveTintColor: "#999",
      }}
    >
      {tabOptions.map(({ id, title, tabBarIcon }) => (
        <Tabs.Screen key={id} name={id} options={{ title, tabBarIcon }} />
      ))}
      <Tabs.Screen name="auth/sso-callback" options={{ href: null }} />
      <Tabs.Screen name="index" options={{ href: null }} />
    </Tabs>
  );
}
