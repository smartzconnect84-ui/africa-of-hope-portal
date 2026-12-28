import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, LogOut, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { academicApi, type AssignmentGroup, type AssignmentGroupMember } from "@/aoh/lib/academics";
import type { Assignment } from "@/aoh/types";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";

/**
 * Group project manager. Staff create groups and assign students; students
 * join one group per group assignment (enforced by the database) and can leave
 * before the group submits.
 */
export default function AssignmentGroupsDialog({
  assignment,
  cohortStudents,
  groups,
  members,
  mode,
  currentUserId,
  onClose,
  onChanged,
}: {
  assignment: Assignment;
  cohortStudents: { id: string; name: string }[];
  groups: AssignmentGroup[];
  members: AssignmentGroupMember[];
  mode: "staff" | "student";
  currentUserId: string;
  onClose: () => void;
  onChanged: (message?: string) => Promise<void> | void;
}) {
  const [name, setName] = useState("");
  const [selectedStudent, setSelectedStudent] = useState("");
  const [busy, setBusy] = useState("");

  const nameOf = (id: string) => cohortStudents.find((s) => s.id === id)?.name ?? "Student";
  const membersOf = (groupId: string) => members.filter((m) => m.group_id === groupId);
  const myMembership = groups.find((g) => membersOf(g.id).some((m) => m.student_id === currentUserId));
  const assignedIds = useMemo(() => new Set(members.map((m) => m.student_id)), [members]);
  const availableStudents = cohortStudents.filter((s) => !assignedIds.has(s.id));

  const createGroup = async () => {
    if (busy) return;
    if (!name.trim()) { toast.error("Enter a group name."); return; }
    if (groups.some((g) => g.name.toLowerCase() === name.trim().toLowerCase())) { toast.error("A group with that name already exists."); return; }
    setBusy("create");
    try {
      await academicApi.createAssignmentGroup(assignment.id, name.trim(), currentUserId);
      setName("");
      toast.success("Group created.");
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the group.");
    } finally { setBusy(""); }
  };

  const deleteGroup = async (group: AssignmentGroup) => {
    if (busy) return;
    if (!window.confirm(`Delete group "${group.name}"? Members will need to join another group. Submissions already handed in are kept.`)) return;
    setBusy(group.id);
    try {
      await academicApi.deleteAssignmentGroup(group.id);
      toast.success("Group deleted.");
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the group.");
    } finally { setBusy(""); }
  };

  const addMember = async (groupId: string, studentId: string) => {
    if (busy || !studentId) return;
    setBusy(`${groupId}:${studentId}`);
    try {
      await academicApi.addAssignmentGroupMember(groupId, studentId);
      setSelectedStudent("");
      toast.success(`${nameOf(studentId)} added to the group.`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add the student to the group.");
    } finally { setBusy(""); }
  };

  const removeMember = async (groupId: string, studentId: string) => {
    if (busy) return;
    setBusy(`${groupId}:${studentId}`);
    try {
      await academicApi.leaveAssignmentGroup(groupId, studentId);
      toast.success(`${nameOf(studentId)} removed from the group.`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove the student.");
    } finally { setBusy(""); }
  };

  const joinGroup = async (group: AssignmentGroup) => {
    if (busy) return;
    if (myMembership) { toast.error(`Leave ${myMembership.name} before joining another group.`); return; }
    setBusy(group.id);
    try {
      await academicApi.joinAssignmentGroup(group.id, currentUserId);
      toast.success(`You joined ${group.name}.`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not join the group.");
    } finally { setBusy(""); }
  };

  const leaveGroup = async (group: AssignmentGroup) => {
    if (busy) return;
    if (!window.confirm(`Leave ${group.name}? You can join another group before submitting.`)) return;
    setBusy(group.id);
    try {
      await academicApi.leaveAssignmentGroup(group.id, currentUserId);
      toast.success(`You left ${group.name}.`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not leave the group.");
    } finally { setBusy(""); }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-[min(44rem,calc(100%-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Project groups: {assignment.title}</DialogTitle>
          <DialogDescription>
            {mode === "staff"
              ? "Create groups and place students. A group hands in one shared submission; the grade and feedback apply to every member."
              : myMembership
                ? `You are in ${myMembership.name}. Your group hands in one shared submission.`
                : "Join one group to work on this project and hand in your shared submission."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {mode === "staff" && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <Label htmlFor="grp-name">New group name</Label>
                <Input id="grp-name" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Team Alpha" maxLength={80} />
              </div>
              <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" disabled={busy === "create"} onClick={() => void createGroup()}>
                {busy === "create" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />} Create group
              </Button>
            </div>
          )}

          {groups.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">
              {mode === "staff" ? "No groups yet. Create the first group above." : "Your instructor has not created project groups yet. Check back soon."}
            </p>
          ) : (
            <div className="space-y-2">
              {groups.map((group) => {
                const groupMembers = membersOf(group.id);
                const isMine = myMembership?.id === group.id;
                return (
                  <div key={group.id} className={`rounded-xl border p-3 ${isMine ? "border-emerald-400 bg-emerald-50/60" : "border-slate-200 bg-white"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        <Users className="h-4 w-4 text-emerald-700" /> {group.name}
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{groupMembers.length} member{groupMembers.length === 1 ? "" : "s"}</span>
                        {isMine && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Your group</span>}
                      </p>
                      <div className="flex items-center gap-1.5">
                        {mode === "staff" ? (
                          <Button type="button" size="sm" variant="ghost" className="h-7 text-rose-600" disabled={Boolean(busy)} onClick={() => void deleteGroup(group)}>
                            <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                          </Button>
                        ) : isMine ? (
                          <Button type="button" size="sm" variant="outline" className="h-7" disabled={Boolean(busy)} onClick={() => void leaveGroup(group)}>
                            {busy === group.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <LogOut className="mr-1 h-3.5 w-3.5" />} Leave group
                          </Button>
                        ) : (
                          <Button type="button" size="sm" variant="outline" className="h-7" disabled={Boolean(busy) || Boolean(myMembership)} onClick={() => void joinGroup(group)}>
                            {busy === group.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <UserPlus className="mr-1 h-3.5 w-3.5" />} Join group
                          </Button>
                        )}
                      </div>
                    </div>
                    {groupMembers.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">No members yet.</p>
                    ) : (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {groupMembers.map((m) => (
                          <li key={m.student_id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                            {nameOf(m.student_id)}
                            {mode === "staff" && (
                              <button type="button" aria-label={`Remove ${nameOf(m.student_id)} from ${group.name}`} disabled={Boolean(busy)} onClick={() => void removeMember(group.id, m.student_id)} className="text-slate-400 hover:text-rose-600">
                                ×
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {mode === "staff" && (
                      <div className="mt-2 flex flex-col gap-1.5 sm:flex-row">
                        <Select value={selectedStudent} onValueChange={setSelectedStudent}>
                          <SelectTrigger className="h-9 w-full text-xs sm:w-64"><SelectValue placeholder="Choose a student to add" /></SelectTrigger>
                          <SelectContent>
                            {availableStudents.length === 0 ? <SelectItem value="__none__" disabled>All students are in a group</SelectItem> : availableStudents.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <Button type="button" size="sm" variant="outline" className="h-9" disabled={!selectedStudent || Boolean(busy)} onClick={() => void addMember(group.id, selectedStudent)}>
                          <UserPlus className="mr-1 h-3.5 w-3.5" /> Add to {group.name}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
