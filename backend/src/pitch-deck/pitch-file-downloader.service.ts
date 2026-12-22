import { Injectable } from '@nestjs/common';
import { downloadPitchFile, DownloadSummary, DownloadOpts } from '../common/pitch-file-downloader';

@Injectable()
export class PitchFileDownloader {
  async download(url: string, opts?: DownloadOpts): Promise<DownloadSummary> {
    return downloadPitchFile(url, opts);
  }
}
