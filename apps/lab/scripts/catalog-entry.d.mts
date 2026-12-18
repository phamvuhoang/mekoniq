export declare function upsertCatalogEntry<T extends {id:string}>(catalog:T[],entry:T):T[];
export declare function writeCatalogEntries(catalogPath:string,entries:{id:string}[]):Promise<void>;
