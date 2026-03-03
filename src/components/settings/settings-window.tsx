import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiKeysTab } from "./api-keys-tab";
import { AudioTab } from "./audio-tab";
import { ModesTab } from "./modes-tab";
import { DictionaryTab } from "./dictionary-tab";
import { HotkeysTab } from "./hotkeys-tab";
import { HistoryTab } from "./history-tab";
import { AdvancedTab } from "./advanced-tab";
import { AboutTab } from "./about-tab";
import { DesktopTab } from "./desktop-tab";

interface SettingsWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsWindow({ open, onOpenChange }: SettingsWindowProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Configure VoiceForge to your preferences.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="api-keys" className="flex-1 overflow-hidden flex flex-col">
          <TabsList className="w-full justify-start flex-wrap h-auto gap-1">
            <TabsTrigger value="api-keys">API Keys</TabsTrigger>
            <TabsTrigger value="audio">Audio</TabsTrigger>
            <TabsTrigger value="modes">Modes</TabsTrigger>
            <TabsTrigger value="dictionary">Dictionary</TabsTrigger>
            <TabsTrigger value="hotkeys">Hotkeys</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger value="advanced">Advanced</TabsTrigger>
            <TabsTrigger value="desktop">Desktop</TabsTrigger>
            <TabsTrigger value="about">About</TabsTrigger>
          </TabsList>
          <div className="flex-1 overflow-y-auto mt-4">
            <TabsContent value="api-keys"><ApiKeysTab /></TabsContent>
            <TabsContent value="audio"><AudioTab /></TabsContent>
            <TabsContent value="modes"><ModesTab /></TabsContent>
            <TabsContent value="dictionary"><DictionaryTab /></TabsContent>
            <TabsContent value="hotkeys"><HotkeysTab /></TabsContent>
            <TabsContent value="history"><HistoryTab /></TabsContent>
            <TabsContent value="advanced"><AdvancedTab /></TabsContent>
            <TabsContent value="desktop"><DesktopTab /></TabsContent>
            <TabsContent value="about"><AboutTab /></TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
