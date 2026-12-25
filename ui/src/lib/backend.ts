// One function for each command of the app. Nothing else calls `invoke`.

import { invoke } from '@tauri-apps/api/core';
import { newId, type FileLabel, type FileObject, type Label, type LabelObject } from './label';

/** A picture file that was read: the file as base64 and its size in pixels. */
export type Picture = { data: string; width: number; height: number };

function toFile(label: Label): FileLabel {
  return { ...label, objects: label.objects.map(toFileObject) };
}

/** The object without its `id`, which the app does not know. */
export function toFileObject(object: LabelObject): FileObject {
  const { id, ...fileObject } = object;
  return fileObject as FileObject;
}

export async function openLabel(path: string): Promise<Label> {
  const label = await invoke<FileLabel>('open_label', { path });
  return { ...label, objects: label.objects.map((object) => ({ ...object, id: newId() })) };
}

export function saveLabel(path: string, label: Label): Promise<void> {
  return invoke('save_label', { path, label: toFile(label) });
}

export function readPicture(path: string): Promise<Picture> {
  return invoke('read_picture', { path });
}

/** The PNG picture of one object: black where the print is black, with soft
    edges for the screen. */
export function drawObject(object: FileObject): Promise<ArrayBuffer> {
  return invoke('draw_object', { object });
}

export function printLabel(label: Label, printer: string, copies: number): Promise<void> {
  return invoke('print_label', { label: toFile(label), printer, copies });
}

export function printerNames(): Promise<string[]> {
  return invoke('printer_names');
}

export function fontNames(): Promise<string[]> {
  return invoke('font_names');
}
