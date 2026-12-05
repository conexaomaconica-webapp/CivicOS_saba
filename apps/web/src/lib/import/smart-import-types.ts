export type ImportCategory =
  | 'logo'
  | 'cover'
  | 'gallery'
  | 'services'
  | 'certifications'
  | 'benefits'
  | 'videos'
  | 'data'
  | 'unclassified'
  | 'incompatible';

export type FileValidationStatus = 'valid' | 'warning' | 'incompatible';

export interface ImageDimensions {
  width: number;
  height: number;
  aspectRatio: string;
  orientation: 'landscape' | 'portrait' | 'square';
}

export interface ClassifiedFileItem {
  id: string;
  name: string;
  relativePath: string;
  subfolderPath: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  category: ImportCategory;
  manualCategory?: ImportCategory;
  manualServiceKey?: string;
  serviceGroupKey?: string;
  benefitGroupKey?: string;
  validationStatus: FileValidationStatus;
  validationMessages: string[];
  sha256?: string;
  duplicateWithinCategory?: boolean;
  duplicateAcrossCategories?: boolean;
  duplicateOfRelativePath?: string;
  dimensions?: ImageDimensions;
  previewUrl?: string;
  extractedText?: string;
  extractedUrls?: string[];
  selected: boolean;
  order: number;
  fileRef?: File;
}

export interface ServiceProposal {
  key: string;
  folderName: string;
  suggestedTitle: string;
  suggestedOrder: number;
  title: string;
  description: string;
  images: ClassifiedFileItem[];
  selectedImageId: string | null;
  textFiles: ClassifiedFileItem[];
  selectedTextFileId: string | null;
  pendingFields: string[];
  selected: boolean;
}

export interface BenefitProposal {
  key: string;
  folderName: string;
  suggestedTitle: string;
  suggestedOrder: number;
  title: string;
  description: string;
  discountPercentage?: number | null;
  externalUrl?: string;
  publishImmediately?: boolean;
  images: ClassifiedFileItem[];
  selectedImageId: string | null;
  textFiles: ClassifiedFileItem[];
  selectedTextFileId: string | null;
  pendingFields: string[];
  selected: boolean;
}

export interface ExistingBusinessContext {
  businessId: string;
  businessName: string;
  planCode: string;
  hasLogo: boolean;
  existingLogoUrl?: string | null;
  hasCover: boolean;
  existingCoverUrl?: string | null;
  galleryCount: number;
  galleryLimit?: number;
  servicesCount: number;
  servicesLimit?: number;
  benefitsCount: number;
  benefitsLimit?: number;
  certificationsEnabled?: boolean;
  certificationsCount: number;
  certificationsLimit?: number;
  hasVideo: boolean;
}

export interface CategoryQuotaInfo {
  category: 'gallery' | 'services' | 'benefits' | 'certifications';
  label: string;
  limit: number | null;
  existingCount: number;
  selectedCount: number;
  availableCount: number | null;
  exceededBy: number;
  allowedInPlan: boolean;
}

export interface ImportAnalysisSummary {
  rootFolderName: string;
  totalFilesFound: number;
  validFilesCount: number;
  selectedFilesCount: number;
  duplicatesCount: number;
  incompatibleCount: number;
  unclassifiedCount: number;
  categoriesDetected: ImportCategory[];
  pendingItems: string[];
  quotaAlerts: string[];
  ignoredSystemFilesCount: number;
}

export interface LocalImportPlanItem {
  localId: string;
  category: ImportCategory;
  originalName: string;
  relativePath: string;
  sha256?: string;
  sizeBytes: number;
  mimeType: string;
  dimensions?: ImageDimensions;
  proposedOrder: number;
  operation: 'create' | 'replace' | 'skip';
  title?: string;
  description?: string;
  url?: string;
  validationStatus: FileValidationStatus;
  pendingReasons: string[];
}

export interface LocalImportPlan {
  businessId: string;
  generatedAtIso: string;
  mode: 'complementary';
  items: LocalImportPlanItem[];
  summary: ImportAnalysisSummary;
}

export interface ImportAnalysisState {
  rootFolderName: string;
  items: ClassifiedFileItem[];
  services: ServiceProposal[];
  benefits: BenefitProposal[];
  quotas: CategoryQuotaInfo[];
  summary: ImportAnalysisSummary;
  keepExistingLogo: boolean;
  keepExistingCover: boolean;
  blockedReason?: string;
}

