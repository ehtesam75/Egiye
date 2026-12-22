export const maxResourceFileBytes = 25 * 1024 * 1024;
export const acceptedResourceExtensions = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];

export function validateResourceFile(file) {
  if (!file) throw new Error('Choose a file to upload.');
  const extension = fileExtension(file.name);
  if (!acceptedResourceExtensions.includes(extension)) throw new Error(`.${extension || 'unknown'} files are not supported. Choose PDF, Office documents, TXT, or an image.`);
  if (file.size > maxResourceFileBytes) throw new Error('Files must be 25 MB or smaller.');
  if (!file.size) throw new Error('This file is empty. Choose a file with content.');
}

export function fileExtension(name) { return String(name || '').split('.').pop().toLowerCase(); }
export function mimeTypeForExtension(extension) {
  return ({ pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' })[extension] || 'application/octet-stream';
}
