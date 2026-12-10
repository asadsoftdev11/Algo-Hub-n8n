import { Platform } from '../services/posts.service';

export type ContentType = 'video' | 'image' | 'text';

export interface ContentTypeInfo {
  id: ContentType;
  label: string;
  description: string;
  platforms: Platform[];
  stages: string[];
}

export const CONTENT_TYPES: ContentTypeInfo[] = [
  {
    id: 'video',
    label: 'Video',
    description: 'A short AI video with a caption',
    platforms: ['TikTok', 'Instagram', 'Facebook', 'LinkedIn', 'YouTube', 'X'],
    stages: [
      'Writing the script',
      'Finding video clips',
      'Building your video',
      'Waiting for the video to finish',
    ],
  },
  {
    id: 'image',
    label: 'Image post',
    description: 'A picture with a caption, like a quote card',
    platforms: ['Instagram', 'Facebook', 'LinkedIn', 'X'],
    stages: ['Writing the text', 'Designing the image', 'Checking the result'],
  },
  {
    id: 'text',
    label: 'Text post',
    description: 'A readable post, like tips or a list',
    platforms: ['Facebook', 'LinkedIn', 'X'],
    stages: ['Understanding your idea', 'Writing your post', 'Polishing the text'],
  },
];

export function parseContentType(text: string): ContentType | null {
  const value = text
    .trim()
    .toLowerCase()
    .replace(/\s*post$/, '');
  return value === 'video' || value === 'image' || value === 'text' ? value : null;
}

export function contentInfo(type: ContentType) {
  return CONTENT_TYPES.find((t) => t.id === type) ?? CONTENT_TYPES[0];
}
