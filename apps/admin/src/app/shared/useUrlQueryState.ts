import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

type UrlValueParser<T> = (raw: string | null) => T;
type UrlValueSerializer<T> = (value: T) => string | null | undefined;

type UrlStateFieldConfig<T> = {
  key?: string;
  parse: UrlValueParser<T>;
  serialize: UrlValueSerializer<T>;
};

export type UrlStateSchema<T extends Record<string, unknown>> = {
  [K in keyof T]: UrlStateFieldConfig<T[K]>;
};

type UseUrlQueryStateOptions = {
  replace?: boolean;
  preserveUnknown?: boolean;
};

type SetUrlQueryStateOptions = {
  replace?: boolean;
  preserveUnknown?: boolean;
};

type UrlStatePatch<T> = Partial<T> | ((prev: T) => Partial<T>);

export function useUrlQueryState<T extends Record<string, unknown>>(
  schema: UrlStateSchema<T>,
  options?: UseUrlQueryStateOptions
) {
  const [searchParams, setSearchParams] = useSearchParams();

  const parseState = useCallback(
    (params: URLSearchParams): T => {
      const next = {} as T;
      (Object.entries(schema) as Array<[keyof T, UrlStateFieldConfig<T[keyof T]>]>).forEach(
        ([stateKey, config]) => {
          const paramKey = config.key ?? String(stateKey);
          next[stateKey] = config.parse(params.get(paramKey));
        }
      );
      return next;
    },
    [schema]
  );

  const state = useMemo(() => parseState(searchParams), [parseState, searchParams]);

  const setState = useCallback(
    (patch: UrlStatePatch<T>, setOptions?: SetUrlQueryStateOptions) => {
      const previous = parseState(searchParams);
      const nextPatch = typeof patch === 'function' ? patch(previous) : patch;
      const nextState = { ...previous, ...nextPatch } as T;
      const preserveUnknown =
        setOptions?.preserveUnknown ?? options?.preserveUnknown ?? true;
      const nextParams = preserveUnknown
        ? new URLSearchParams(searchParams)
        : new URLSearchParams();

      (
        Object.entries(schema) as Array<
          [keyof T, UrlStateFieldConfig<T[keyof T]>]
        >
      ).forEach(([stateKey, config]) => {
        const paramKey = config.key ?? String(stateKey);
        nextParams.delete(paramKey);
        const serialized = config.serialize(nextState[stateKey]);
        if (serialized != null && serialized !== '') {
          nextParams.set(paramKey, serialized);
        }
      });

      if (nextParams.toString() !== searchParams.toString()) {
        setSearchParams(nextParams, {
          replace: setOptions?.replace ?? options?.replace ?? true,
        });
      }
    },
    [options?.preserveUnknown, options?.replace, parseState, schema, searchParams, setSearchParams]
  );

  return [state, setState] as const;
}
