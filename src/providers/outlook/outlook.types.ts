export interface GraphMessageListResponse {
  value: any[];
  '@odata.nextLink'?: string;
}

export interface GraphRecipient {
  emailAddress: {
    name: string;
    address: string;
  };
}

export interface OutlookAuthState {
  accountId: number;
  nonce: string;
}
